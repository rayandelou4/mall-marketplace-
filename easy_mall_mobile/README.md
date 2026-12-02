# Mall Mobile (React Native / Expo — Android & iOS)

Application mobile native Android & iOS connectée au backend Express/WebSocket de **Mall** (`/api/v1/*` et `/ws/messaging/:id/`).

## Démarrage rapide

```bash
cd easy_mall_mobile
npm install
npm start
```

- **Android** : `npm run android` (ou scannez le QR code avec Expo Go).
- **iOS** : `npm run ios` (simulateur Xcode ou Expo Go sur iPhone).
- **Vérification TypeScript** : `npm run typecheck`

## Configuration du serveur backend

Par défaut, l'application pointe vers l'URL définie dans `EXPO_PUBLIC_API_URL` (ou le serveur Cloud Run actif).
Vous pouvez modifier l'URL du backend directement depuis l'écran **Paramètres -> Serveur API** dans l'application (ex. `http://10.0.2.2:3000` sur émulateur Android, `http://localhost:3000` sur simulateur iOS, ou votre IP locale sur appareil physique).

## Comptes de démonstration

- Vendeur Pro : `amina@mall.cd` / `MallDemo2026!`
- Vendeur Pro Tech : `david@mall.cd` / `MallDemo2026!`
- Vendeur Particulier : `grace@mall.cd` / `MallDemo2026!`
- Administrateur : `admin@mall.cd` / `MallDemo2026!`
- Code de vérification e-mail de secours : `123456`
