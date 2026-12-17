# DALEMeet: cara deploy

1. **Firebase**: cipta projek. Hidupkan Authentication > Google, dan cipta Firestore.
   Tambah Web App, salin config ke `public/config.js`.
   Tampal `firestore.rules` di tab Rules (tukar EMAIL_OWNER), kemudian Publish.
2. **LiveKit** (server video, cloud.livekit.io): cipta projek, ambil URL, API Key, API Secret.
   Letak URL dalam `config.js`.
3. **Google Cloud Console** (projek sama dengan Firebase): enable Google Drive API.
   Cipta OAuth Client ID (Web), tambah domain Pages anda di Authorized JavaScript origins.
   Letak Client ID dalam `config.js`. Jika consent screen status "Testing", tambah email anda sebagai test user.
4. **Cloudflare Pages**, dari folder ini:
   `npx wrangler pages deploy public --project-name dalemeet`
   (Jangan guna drag-and-drop, folder `functions` tidak akan jalan.)
5. Dalam Pages > Settings > Variables and Secrets, tambah:
   LIVEKIT_KEY, LIVEKIT_SECRET, FIREBASE_API_KEY, FIREBASE_PROJECT_ID, OWNER_EMAIL.
   Kemudian deploy semula.
6. Firebase > Authentication > Settings > Authorized domains: tambah domain Pages anda.

## Nota
- Kehadiran direkod semasa owner berada dalam meeting.
- Rakaman: guna Chrome/Edge di komputer. Fail disimpan dalam memori sehingga dimuat naik.
- Filter warna mungkin tidak berfungsi di Safari.
