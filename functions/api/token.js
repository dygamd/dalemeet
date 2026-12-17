const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const enc=s=>new TextEncoder().encode(s);
const hmac=async(secret,data)=>crypto.subtle.sign("HMAC",await crypto.subtle.importKey("raw",enc(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]),enc(data));
const fail=(error,status=403)=>Response.json({error},{status});

export async function onRequestPost({request,env}){
  const {room,name,code,idToken,action}=await request.json();
  if(!/^[\w-]{6,40}$/.test(room||""))return fail("Meeting tidak sah.",400);
  const r=await fetch(`https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/rooms/${room}?key=${env.FIREBASE_API_KEY}`);
  if(!r.ok)return fail("Meeting tidak dijumpai.",404);
  const isPrivate=(await r.json()).fields.private?.booleanValue;

  let host=false;
  if(idToken){
    const u=await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`,{method:"POST",body:JSON.stringify({idToken})})).json();
    const me=u.users?.[0];
    host=!!me?.emailVerified&&me.email===env.OWNER_EMAIL;
  }
  const real=b64(await hmac(env.LIVEKIT_SECRET,"code:"+room)).replace(/[-_]/g,"X").slice(0,8).toUpperCase();
  if(action==="code")return host?Response.json({code:real}):fail("Owner sahaja.");
  if(isPrivate&&!host&&code!==real)return fail("Kod kelas salah. Minta kod daripada cikgu.");

  const now=Math.floor(Date.now()/1000);
  const body=[{alg:"HS256",typ:"JWT"},{iss:env.LIVEKIT_KEY,sub:(host?"host-":"guest-")+crypto.randomUUID(),name:String(name||"Tetamu").slice(0,40),nbf:now-10,exp:now+21600,
    video:{roomJoin:true,room,canPublish:true,canSubscribe:true,canPublishData:true}}].map(o=>b64(enc(JSON.stringify(o)))).join(".");
  return Response.json({token:body+"."+b64(await hmac(env.LIVEKIT_SECRET,body)),host});
}
