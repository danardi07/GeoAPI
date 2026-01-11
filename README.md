# GeofenceAPI

GeofenceAPI adalah aplikasi Node.js + Express yang menyediakan:

- REST API untuk cek “absensi dalam radius” (geofence)
- CRUD geofence berbasis MySQL
- Halaman web test (UI) di root (`/`) dengan peta (Leaflet + OpenStreetMap) untuk memilih koordinat

## Ringkas fitur

- Cek absensi: `POST /api/attendance/check`
  - `status: success` jika user berada dalam radius
  - `status: rejected` jika user di luar radius
- CRUD geofence MySQL: `GET/POST/PUT/DELETE /api/geofences`
- Keamanan API key (opsional tapi direkomendasikan untuk public)
- Tile proxy OSM: `GET /tiles/:z/:x/:y.png` agar peta tidak “biru” saat tile domain diblokir jaringan/adblock

## Dokumentasi arsitektur

Lihat penjelasan komponen, alur request, dan keputusan desain di `docs/ARCHITECTURE.md`.

## Kebutuhan

- Node.js (disarankan LTS)
- MySQL (untuk CRUD geofence & default geofence dari DB)

## Instalasi & Menjalankan

1) Install dependencies:

```bash
npm install
```

2) Buat file env:

Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

3) Konfigurasi `.env`

Minimal untuk MySQL:

- `DB_HOST`
- `DB_PORT` (default 3306)
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`

Opsional tapi direkomendasikan:

- `API_KEY` (untuk mengunci endpoint `/api/*`)
- `DEFAULT_GEOFENCE_ID` (geofence default dari tabel `geofences`)

Fallback default geofence via env (dipakai jika tidak ada geofenceId & DEFAULT_GEOFENCE_ID kosong):

- `GEOFENCE_CENTER_LAT`
- `GEOFENCE_CENTER_LNG`
- `GEOFENCE_RADIUS_M`

4) Siapkan database MySQL

- Pastikan MySQL berjalan
- Buat database sesuai `DB_NAME` (contoh):

```sql
CREATE DATABASE geofence_api;
```

5) Jalankan migrasi (buat tabel `geofences`):

```bash
npm run db:migrate
```

6) Jalankan server:

```bash
npm run start
```

Server default berjalan di `http://localhost:3000` (ubah dengan `PORT`).

## Halaman web (UI) untuk testing

Buka `http://localhost:3000`.

Di halaman ini kamu bisa:

- Isi `lat/lng` user (atau klik peta)
- Isi `centerLat/centerLng` geofence (klik peta saat mode “Set Center”)
- Isi `radiusM` atau pakai `geofenceId`
- Klik “Pakai Lokasi Saya” untuk ambil lokasi browser dan memindahkan peta

Catatan: mode peta ada 2:

- **Set User**: klik/drag marker akan mengisi `lat/lng`
- **Set Center**: klik/drag marker akan mengisi `centerLat/centerLng`

## Keamanan: API Key

Jika `API_KEY` di-set pada `.env`, maka semua endpoint `/api/*` butuh API key (kecuali `GET /api/health`).

Client mengirim API key via:

- Header: `x-api-key: <API_KEY>`
- Atau: `Authorization: Bearer <API_KEY>`

Jika `API_KEY` kosong/tidak di-set, API tidak diblok (mode dev).

### Penting (Windows): env var bisa override `.env`

Kalau kamu pernah set environment variable `API_KEY` di terminal/Windows, nilainya bisa menimpa `.env`.

Jika tiba-tiba dapat `401` padahal `.env` sudah benar:

- Tutup server
- Buka terminal baru, lalu jalankan server lagi
- Pastikan tidak ada env var `API_KEY` yang “nempel”

## Konsep geofence yang dipakai saat cek absensi

Endpoint `POST /api/attendance/check` memilih geofence dengan prioritas:

1. `centerLat/centerLng/radiusM` di body request (paling tinggi)
2. `geofenceId` dari body atau query (`?geofenceId=1`) → ambil dari MySQL
3. `DEFAULT_GEOFENCE_ID` dari `.env` → ambil dari MySQL
4. Fallback ke `GEOFENCE_CENTER_LAT/GEOFENCE_CENTER_LNG/GEOFENCE_RADIUS_M` dari `.env`

Kalau semuanya tidak tersedia, server akan mengembalikan error `500` dengan pesan konfigurasi.

## API Reference

Base URL:

- Local: `http://localhost:3000`

## Cara user/pihak ketiga menggunakan API

Bagian ini untuk developer aplikasi lain yang mau memakai layanan GeofenceAPI kamu.

### 1) Dapatkan base URL

Pemilik server akan memberikan base URL, misalnya:

- `https://geofence.domainkamu.com`

Di lokal (testing) bisa pakai:

- `http://localhost:3000`

### 2) Dapatkan API key (jika diaktifkan)

Jika server mengaktifkan `API_KEY`, maka client WAJIB mengirim API key di setiap request `/api/*`.

Pilih salah satu format header:

- `x-api-key: <API_KEY>`
- atau `Authorization: Bearer <API_KEY>`

Kalau API key salah/tidak ada, server akan balas `401 unauthorized`.

### 3) Panggil endpoint yang diperlukan

Umumnya client memakai salah satu pola berikut:

- Punya daftar geofence (MySQL) → pakai `geofenceId`
- Tidak pakai DB geofence → kirim `centerLat/centerLng/radiusM` langsung

Contoh paling umum untuk absensi:

- `POST /api/attendance/check` dengan `lat/lng` user + `geofenceId`

### Langkah-langkah (flow absensi) untuk user

Ini alur yang paling sering dipakai oleh aplikasi absensi:

1) Simpan konfigurasi koneksi

- `baseUrl` (contoh: `https://geofence.domainkamu.com`)
- `apiKey` (jika diwajibkan)

2) Dapatkan `geofenceId` (jika memakai DB geofence)

- Biasanya `geofenceId` diberikan oleh admin/owner sistem (mis. geofence “Kantor Pusat” punya id 1)
- Alternatif: kalau kamu tidak memakai DB geofence, lewati langkah ini dan kirim `centerLat/centerLng/radiusM` langsung

3) Ambil lokasi user (GPS)

- Ambil `lat` dan `lng` dari device (mobile/web)
- Pastikan nilai dalam rentang valid: `lat [-90..90]`, `lng [-180..180]`

4) Kirim request check absensi

- Endpoint: `POST /api/attendance/check`
- Body minimal: `{ lat, lng }`
- Tambahkan salah satu:
  - `{ geofenceId }`, atau
  - `{ centerLat, centerLng, radiusM }`

5) Baca response dan tentukan hasil

- Jika `ok=true` dan `allowed=true` → absensi disetujui
- Jika `ok=true` dan `allowed=false` → absensi ditolak (di luar radius)
- Gunakan `distanceM` untuk menampilkan info jarak user ke center

6) Handle error yang umum

- `401`: API key salah/tidak dikirim → periksa header `x-api-key` / `Authorization`
- `400`: input tidak valid → periksa `lat/lng` dan (jika kirim) `centerLat/centerLng/radiusM`
- `500`: default geofence belum terset → pastikan ada `DEFAULT_GEOFENCE_ID` atau fallback env atau kirim geofence langsung

### Contoh request untuk user (curl)

Check absensi pakai geofenceId:

```bash
curl -X POST https://geofence.domainkamu.com/api/attendance/check \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d "{\"lat\":-6.2001,\"lng\":106.8167,\"geofenceId\":1}"
```

Check absensi pakai center/radius langsung:

```bash
curl -X POST https://geofence.domainkamu.com/api/attendance/check \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d "{\"lat\":-6.2001,\"lng\":106.8167,\"centerLat\":-6.2,\"centerLng\":106.816666,\"radiusM\":150}"
```

### Contoh integrasi dari JavaScript (fetch)

Catatan: contoh ini untuk aplikasi server-side (backend) atau environment yang mengizinkan akses ke base URL tersebut.

```js
async function checkAttendance({ baseUrl, apiKey, lat, lng, geofenceId }) {
  const res = await fetch(`${baseUrl}/api/attendance/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey
    },
    body: JSON.stringify({ lat, lng, geofenceId })
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.reason || `HTTP ${res.status}`);
  return data;
}
```

### Response yang perlu dipakai client

Client biasanya cukup mengecek:

- `ok` harus `true`
- `allowed` boolean
- `status` (`success` atau `rejected`)
- `distanceM` untuk informasi jarak aktual

### Error umum

- `401` `unauthorized`: API key tidak dikirim / salah
- `400` `rejected`: input `lat/lng` (atau `centerLat/centerLng/radiusM`) tidak valid
- `404`: endpoint tidak ada
- `500`: server belum dikonfigurasi default geofence (atau error internal)

### Catatan CORS (kalau dipanggil dari browser)

API ini mendukung CORS, tapi default-nya non-aktif (lebih aman). Kalau client ingin memanggil dari aplikasi web (browser) beda domain, aktifkan CORS dan whitelist origin.

Konfigurasi di `.env`:

- `CORS_ENABLED=true`
- `CORS_ALLOWED_ORIGINS=https://app.domainkamu.com,https://admin.domainkamu.com`
- `CORS_ALLOW_CREDENTIALS=false`

Catatan:

- Jika `CORS_ALLOWED_ORIGINS=*`, semua origin diizinkan (kurang disarankan untuk public).
- Untuk keamanan, paling aman panggil API dari backend (server-to-server) dan jangan expose API key ke browser publik.

### Health

`GET /api/health`

Response:

```json
{ "ok": true, "service": "geofence-api", "time": "2026-01-05T00:00:00.000Z" }
```

### Check attendance (geofence)

`POST /api/attendance/check`

Headers (jika `API_KEY` di-set):

- `x-api-key: <API_KEY>` atau `Authorization: Bearer <API_KEY>`

Body JSON:

```json
{
  "lat": -6.2001,
  "lng": 106.8167,
  "geofenceId": 1,
  "centerLat": -6.2,
  "centerLng": 106.816666,
  "radiusM": 150
}
```

Field yang wajib:

- `lat`, `lng`

Field opsional:

- `geofenceId` (ambil geofence dari DB)
- atau `centerLat`, `centerLng`, `radiusM` (override langsung)

Response sukses:

```json
{
  "ok": true,
  "status": "success",
  "allowed": true,
  "distanceM": 23.12,
  "radiusM": 150,
  "geofence": { "centerLat": -6.2, "centerLng": 106.816666, "source": "db", "id": 1, "name": "Kantor" },
  "message": "Approved: inside geofence radius."
}
```

Jika di luar radius:

- `status: rejected`, `allowed: false`

### CRUD Geofence (MySQL)

Semua endpoint ini butuh MySQL terkonfigurasi.

#### List geofence

`GET /api/geofences`

#### Get geofence by id

`GET /api/geofences/:id`

#### Create geofence

`POST /api/geofences`

Body:

```json
{ "name": "Kantor", "centerLat": -6.2, "centerLng": 106.816666, "radiusM": 150 }
```

#### Update geofence

`PUT /api/geofences/:id`

Body (partial update boleh):

```json
{ "name": "Kantor Pusat", "radiusM": 200 }
```

#### Delete geofence

`DELETE /api/geofences/:id`

## Contoh penggunaan (curl & PowerShell)

### 1) Create geofence

```bash
curl -X POST http://localhost:3000/api/geofences \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d "{\"name\":\"Kantor\",\"centerLat\":-6.2,\"centerLng\":106.816666,\"radiusM\":150}"
```

### 2) Check absensi pakai geofenceId

```bash
curl -X POST http://localhost:3000/api/attendance/check \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d "{\"lat\":-6.2001,\"lng\":106.8167,\"geofenceId\":1}"
```

### 3) Check absensi pakai center/radius langsung

```bash
curl -X POST http://localhost:3000/api/attendance/check \
  -H "Content-Type: application/json" \
  -H "x-api-key: YOUR_API_KEY" \
  -d "{\"lat\":-6.2001,\"lng\":106.8167,\"centerLat\":-6.2,\"centerLng\":106.816666,\"radiusM\":150}"
```

### PowerShell (Invoke-RestMethod)

```powershell
$headers = @{ 'x-api-key' = 'YOUR_API_KEY' }
$body = @{ lat = -6.2001; lng = 106.8167; geofenceId = 1 } | ConvertTo-Json
Invoke-RestMethod -Method Post http://localhost:3000/api/attendance/check -Headers $headers -ContentType 'application/json' -Body $body
```

## Catatan produksi (hosting public)

- Set `API_KEY` (wajib untuk public) dan jalankan di balik HTTPS (reverse proxy seperti Nginx/Caddy/IIS).
- Endpoint tile proxy (`/tiles/...`) akan meneruskan request ke OpenStreetMap. Untuk penggunaan skala besar, sebaiknya gunakan tile provider sendiri atau caching/rate limit di reverse proxy.
- Jika port bentrok (`EADDRINUSE`), ubah `PORT` di `.env` (mis. `PORT=3001`).
