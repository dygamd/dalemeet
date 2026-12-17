import {initializeApp} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,onAuthStateChanged} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {getFirestore,doc,collection,setDoc,updateDoc,getDoc,getDocs,onSnapshot} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {firebaseConfig,LIVEKIT_URL,GOOGLE_CLIENT_ID} from "./config.js";

const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
const $=id=>document.getElementById(id), id=new URLSearchParams(location.search).get("r");
const LK=LivekitClient, link=r=>`${location.origin}/?r=${r}`;
const el=(tag,text,fn)=>{const e=document.createElement(tag);e.textContent=text;if(fn)e.onclick=fn;return e};
await auth.authStateReady();
const api=async body=>{
  const r=await fetch("/api/token",{method:"POST",body:JSON.stringify({...body,idToken:await auth.currentUser?.getIdToken()})});
  const d=await r.json(); if(!r.ok)throw Error(d.error); return d;
};
$("login").onclick=()=>signInWithPopup(auth,new GoogleAuthProvider());

/* ---------- Dashboard ---------- */
async function dashboard(){
  let snap;
  try{snap=await getDocs(collection(db,"rooms"))}catch{return alert("Akaun ini bukan owner.")}
  $("dash").hidden=false;$("login").hidden=true;
  $("list").replaceChildren(...snap.docs.sort((a,b)=>b.data().created-a.data().created).map(d=>{
    const x=d.data(),box=el("div",""); box.className="item";
    const cal=()=>{
      const f=t=>new Date(t).toISOString().replace(/[-:]|\.\d{3}/g,"");
      const q=new URLSearchParams({action:"TEMPLATE",text:x.title,dates:f(x.start)+"/"+f(x.start+x.dur*6e4),details:"Sertai DALEMeet: "+link(d.id),location:link(d.id)});
      open("https://calendar.google.com/calendar/render?"+q);
    };
    box.append(el("b",x.title+(x.private?" (private)":"")),el("div",new Date(x.start).toLocaleString("ms-MY")),
      el("button","Masuk",()=>location.href=link(d.id)),el("button","Salin link",()=>navigator.clipboard.writeText(link(d.id))),
      el("button","Google Calendar",cal),el("button","Kehadiran (CSV)",()=>csv(d.id,x.title)));
    if(x.private)box.append(el("button","Tunjuk kod",async()=>prompt("Kod kelas",(await api({room:d.id,action:"code"})).code)));
    return box;
  }));
}
$("create").onclick=async()=>{
  const r=crypto.randomUUID().slice(0,10);
  await setDoc(doc(db,"rooms",r),{title:$("title").value||"Kelas DALE",private:$("priv").checked,start:new Date($("when").value||Date.now()).getTime(),dur:+$("dur").value||60,created:Date.now(),wb:false,timerEnd:0});
  dashboard();
};
async function csv(r,title){
  const s=await getDocs(collection(db,"rooms",r,"attendance"));
  const t=v=>v?new Date(v).toLocaleString("ms-MY"):"";
  const rows=s.docs.map(d=>d.data()).map(a=>[a.name,t(a.in),t(a.out),a.out?Math.round((a.out-a.in)/6e4):""]);
  const out=[["Nama","Masuk","Keluar","Minit"],...rows].map(r=>r.map(c=>`"${String(c).replace(/^[=+\-@]/,"'$&").replaceAll('"','""')}"`).join(",")).join("\n");
  const a=el("a","");a.href=URL.createObjectURL(new Blob(["\ufeff"+out]));a.download=title+".csv";a.click();
}

/* ---------- Meeting ---------- */
let room,isHost,info,recorder;
const send=(o,to)=>room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(o)),{reliable:true,...(to&&{destinationIdentities:to})});
const say=t=>{$("log").append(el("p",t));$("log").scrollTop=1e9};
function tile(track,p){
  if(track.kind==="audio"){const a=track.attach();a.dataset.sid=track.sid;return document.body.append(a)}
  const d=el("div","");d.className="tile";d.dataset.sid=track.sid;d.dataset.who=p.identity;
  d.append(track.attach(),el("span",p.name+(track.source==="screen_share"?" (skrin)":"")));$("grid").append(d);
}
const drop=track=>{track.detach().forEach(e=>e.remove());document.querySelector(`.tile[data-sid="${track.sid}"]`)?.remove()};
const seen={};
function attend(p,joined){
  if(!isHost)return;
  if(joined){seen[p.identity]=doc(collection(db,"rooms",id,"attendance"));setDoc(seen[p.identity],{name:p.name,in:Date.now(),out:0})}
  else if(seen[p.identity])updateDoc(seen[p.identity],{out:Date.now()});
}
const audioOpts=on=>({echoCancellation:true,noiseSuppression:on,autoGainControl:true,voiceIsolation:on});

$("join").onclick=async()=>{
  try{
    $("join").disabled=true;
    const name=$("name").value.trim();if(!name)throw Error("Isi nama dahulu.");
    const t=await api({room:id,name,code:$("code").value.trim().toUpperCase()});isHost=t.host;
    room=new LK.Room({adaptiveStream:true,dynacast:true,audioCaptureDefaults:audioOpts(true)});
    const E=LK.RoomEvent;
    room.on(E.TrackSubscribed,(tr,_,p)=>tile(tr,p)).on(E.TrackUnsubscribed,drop)
      .on(E.LocalTrackPublished,pub=>pub.track.kind==="video"&&tile(pub.track,room.localParticipant))
      .on(E.LocalTrackUnpublished,pub=>drop(pub.track))
      .on(E.ParticipantConnected,p=>attend(p,true)).on(E.ParticipantDisconnected,p=>attend(p,false))
      .on(E.Disconnected,()=>location.reload())
      .on(E.DataReceived,(buf,p)=>{
        const m=JSON.parse(new TextDecoder().decode(buf));if(!p)return;
        if(m.chat)say(p.name+": "+m.chat);
        if(m.hand){say("✋ "+p.name+" angkat tangan");$("chat").hidden=false}
        if(m.mute&&p.identity.startsWith("host-"))room.localParticipant.setMicrophoneEnabled(false).then(sync);
      });
    await room.connect(LIVEKIT_URL,t.token);
    $("lobby").hidden=true;$("room").hidden=false;$("host").hidden=!isHost;$("htitle").textContent=info.title;
    room.remoteParticipants.forEach(p=>attend(p,true));
    await room.localParticipant.enableCameraAndMicrophone().catch(()=>say("Kamera atau mic tidak dibenarkan."));
    sync();
    onSnapshot(doc(db,"rooms",id),s=>{
      info=s.data();$("wb").hidden=!info.wb;
      if(info.wb&&!$("wb").src)$("wb").src="https://dalewhiteboard.pages.dev/?room="+id;
    });
  }catch(e){$("err").textContent=e.message;$("join").disabled=false}
};
setInterval(()=>{
  const s=info?.timerEnd?Math.max(0,Math.round((info.timerEnd-Date.now())/1000)):null;
  $("timer").textContent=(recorder?.state==="recording"?"● Merakam  ":"")+(s===null?"":s?`${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`:"Masa tamat");
},500);
function sync(){const p=room.localParticipant;$("mic").classList.toggle("on",p.isMicrophoneEnabled);$("cam").classList.toggle("on",p.isCameraEnabled)}
$("mic").onclick=async()=>{await room.localParticipant.setMicrophoneEnabled(!room.localParticipant.isMicrophoneEnabled);sync()};
$("cam").onclick=async()=>{await room.localParticipant.setCameraEnabled(!room.localParticipant.isCameraEnabled);if(!room.localParticipant.isCameraEnabled)stopFx();sync()};
$("noise").onclick=async()=>{
  const on=$("noise").classList.toggle("on");
  await room.localParticipant.getTrackPublication("microphone")?.track.restartTrack(audioOpts(on));
};
$("share").onclick=()=>room.localParticipant.setScreenShareEnabled(!room.localParticipant.isScreenShareEnabled,{audio:true}).catch(()=>say("Kongsi skrin dibatalkan."));
$("hand").onclick=()=>{send({hand:1});say("Anda angkat tangan")};
$("chatbtn").onclick=()=>$("chat").hidden=!$("chat").hidden;
$("msg").onkeydown=e=>{if(e.key==="Enter"&&e.target.value){send({chat:e.target.value});say("Saya: "+e.target.value);e.target.value=""}};
$("copy").onclick=()=>navigator.clipboard.writeText(link(id));
$("leave").onclick=async()=>{
  if(recorder?.state==="recording")return alert("Hentikan rakaman dahulu.");
  if(isHost)await Promise.all([...room.remoteParticipants.values()].map(p=>attend(p,false)));
  room.disconnect();
};
$("wbbtn").onclick=()=>updateDoc(doc(db,"rooms",id),{wb:!info.wb});
$("timebtn").onclick=()=>{const m=prompt("Berapa minit? (0 untuk tutup)","10");if(m!==null)updateDoc(doc(db,"rooms",id),{timerEnd:+m>0?Date.now()+m*6e4:0})};
$("muteall").onclick=()=>send({mute:1});

/* ---------- Virtual background & filter ---------- */
let fx,image;
function stopFx(){
  if(!fx)return;fx.worker.terminate();fx.raw.getTracks().forEach(t=>t.stop());fx.seg.close();fx.out.stop();fx=null;
}
async function applyFx(){
  const lp=room.localParticipant,need=$("bg").value||$("filter").value!=="none";
  if(!need){if(fx){await lp.unpublishTrack(fx.out);stopFx();await lp.setCameraEnabled(true)}return sync()}
  if(fx)return;
  await lp.setCameraEnabled(false);
  const old=lp.getTrackPublication("camera")?.track;if(old)await lp.unpublishTrack(old);
  const raw=await navigator.mediaDevices.getUserMedia({video:{width:640,height:360}});
  const v=document.createElement("video");v.muted=true;v.srcObject=raw;await v.play();
  const c=document.createElement("canvas");c.width=v.videoWidth;c.height=v.videoHeight;const g=c.getContext("2d");
  const seg=new SelfieSegmentation({locateFile:f=>"https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/"+f});
  seg.setOptions({modelSelection:1});
  seg.onResults(r=>{
    const W=c.width,H=c.height,bg=$("bg").value,f=$("filter").value;
    g.save();g.clearRect(0,0,W,H);
    if(bg){g.drawImage(r.segmentationMask,0,0,W,H);g.globalCompositeOperation="source-in"}
    g.filter=f;g.drawImage(r.image,0,0,W,H);
    if(bg){
      g.globalCompositeOperation="destination-over";g.filter="none";
      if(bg==="blur"){g.filter="blur(10px)";g.drawImage(r.image,0,0,W,H)}
      else if(bg[0]==="#"){g.fillStyle=bg;g.fillRect(0,0,W,H)}
      else if(image?.complete)g.drawImage(image,0,0,W,H);
    }
    g.restore();
  });
  // Worker sebagai jam supaya video tidak beku bila tab disembunyikan
  const worker=new Worker(URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),50)"])));
  let busy=false;worker.onmessage=async()=>{if(busy)return;busy=true;await seg.send({image:v});busy=false};
  const out=c.captureStream(20).getVideoTracks()[0];
  fx={worker,raw,seg,out};await lp.publishTrack(out,{source:LK.Track.Source.Camera});sync();
}
const loadImg=src=>{image=new Image();image.src=src};
$("bg").onchange=()=>{const v=$("bg").value;if(v==="file")return $("file").click();if(v.startsWith("/"))loadImg(v);applyFx()};
$("file").onchange=e=>{if(e.target.files[0]){loadImg(URL.createObjectURL(e.target.files[0]));applyFx()}};
$("filter").onchange=applyFx;

/* ---------- Rakaman -> Google Drive ---------- */
let driveToken;
$("rec").onclick=async()=>{
  if(recorder?.state==="recording")return recorder.stop();
  try{
    driveToken=await new Promise((ok,no)=>google.accounts.oauth2.initTokenClient({client_id:GOOGLE_CLIENT_ID,scope:"https://www.googleapis.com/auth/drive.file",callback:r=>r.access_token?ok(r.access_token):no(Error(r.error)),error_callback:no}).requestAccessToken());
    alert("Seterusnya pilih tab DALEMeet ini dan tandakan 'Share tab audio'.");
    const screen=await navigator.mediaDevices.getDisplayMedia({video:true,audio:true,preferCurrentTab:true});
    const mic=await navigator.mediaDevices.getUserMedia({audio:true});
    const ac=new AudioContext(),mix=ac.createMediaStreamDestination();
    [screen,mic].forEach(s=>s.getAudioTracks().length&&ac.createMediaStreamSource(s).connect(mix));
    const parts=[];recorder=new MediaRecorder(new MediaStream([...screen.getVideoTracks(),...mix.stream.getTracks()]),{mimeType:"video/webm"});
    recorder.ondataavailable=e=>parts.push(e.data);
    screen.getVideoTracks()[0].onended=()=>recorder.state==="recording"&&recorder.stop();
    recorder.onstop=async()=>{
      [screen,mic].forEach(s=>s.getTracks().forEach(t=>t.stop()));ac.close();$("rec").textContent="Rakam";
      const blob=new Blob(parts,{type:"video/webm"}),name=`${info.title} ${new Date().toISOString().slice(0,16)}.webm`;
      say("Memuat naik ke Google Drive, jangan tutup tab…");
      try{await upload(blob,name);say("Rakaman sudah disimpan di Google Drive.")}
      catch{const a=el("a","Muat naik gagal. Tekan untuk simpan rakaman.");a.href=URL.createObjectURL(blob);a.download=name;$("log").append(a)}
      $("chat").hidden=false;
    };
    recorder.start(1000);$("rec").textContent="Henti rakam";
  }catch(e){say("Rakaman tidak bermula: "+(e.message||e.type));$("chat").hidden=false}
};
async function upload(blob,name){
  // Minta token baharu secara senyap kerana token tamat selepas sejam
  driveToken=await new Promise(ok=>{google.accounts.oauth2.initTokenClient({client_id:GOOGLE_CLIENT_ID,scope:"https://www.googleapis.com/auth/drive.file",prompt:"",callback:r=>ok(r.access_token||driveToken),error_callback:()=>ok(driveToken)}).requestAccessToken()});
  const start=await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",{method:"POST",headers:{Authorization:"Bearer "+driveToken,"Content-Type":"application/json"},body:JSON.stringify({name})});
  if(!start.ok)throw Error();
  const put=await fetch(start.headers.get("Location"),{method:"PUT",body:blob});if(!put.ok)throw Error();
}
onbeforeunload=e=>{if(recorder?.state==="recording")e.preventDefault()};

/* ---------- Mula ---------- */
if(id){
  const s=await getDoc(doc(db,"rooms",id));
  $("lobby").hidden=false;
  if(s.exists()){info=s.data();$("rname").textContent=info.title;$("code").hidden=!info.private||!!auth.currentUser;$("name").value=auth.currentUser?.displayName||""}
  else{$("rname").textContent="Meeting tidak dijumpai";$("join").hidden=$("name").hidden=true}
}else{$("home").hidden=false;onAuthStateChanged(auth,u=>u&&dashboard())}
