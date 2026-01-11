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

## Cara user/pihak ketiga menggunakan API

Bagian ini untuk developer aplikasi lain yang mau memakai layanan GeofenceAPI kamu.

### 1) Dapatkan base URL

Pemilik server akan memberikan base URL, misalnya:

- `https://geofence.domainkamu.com`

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

