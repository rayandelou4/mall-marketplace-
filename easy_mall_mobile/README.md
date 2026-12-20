# Mall Mobile (React Native / Expo — Android, iOS & Web)

Application mobile native Android & iOS (SDK Expo 52) connectée au backend Express/WebSocket de **Mall** (`/api/v1/*` et `/ws/messaging/:id/`).

## Prérequis & Démarrage rapide

```bash
cd easy_mall_mobile
npm install
npm start
```

- **Expo Go (test rapide sans Google OAuth natif)** : scannez le QR code affiché dans le terminal avec l'application Expo Go.
- **Development Build (recommandé pour Google OAuth, caméra & builds natifs)** :
  ```bash
  npx eas build --profile development --platform android
  # ou sur iOS :
  npx eas build --profile development --platform ios
  ```
- **Android / iOS en local** : `npm run android` ou `npm run ios`
- **Vérification TypeScript** : `npm run typecheck`

## Variables d'environnement publiques (`easy_mall_mobile/.env`)

Un fichier `.env` est prêt avec l'URL du backend et Cloudinary :
- `EXPO_PUBLIC_API_URL` : URL du serveur backend Mall
- `EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME` / `EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET`
- `EXPO_PUBLIC_GOOGLE_CLIENT_ID` (Web)
- `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` (Package `cd.mall.mobile`)
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (Bundle ID `cd.mall.mobile`)
- `EXPO_PUBLIC_EAS_PROJECT_ID` (optionnel : requis pour les jetons Expo Push sur les builds EAS/natifs)

> Ces identifiants Google peuvent aussi être renseignés uniquement côté serveur (`GOOGLE_CLIENT_ID`, `GOOGLE_ANDROID_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID`) : l'application les récupère automatiquement au démarrage. Pour iOS natif, renseigner aussi `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` dans `.env` permet à `app.config.js` d'enregistrer automatiquement le schéma inversé Google dans `CFBundleURLTypes`.

## Notifications push (Android & iOS)

L'application utilise `expo-notifications` avec les canaux Android (`messages`, `orders`, `alerts`, `default`) et enregistre automatiquement le jeton push après connexion auprès du serveur Mall.
- Pour tester la réception réelle des notifications push, utilisez un **téléphone physique** avec un Development Build EAS (`npx eas build --profile development`).
- Côté serveur, la variable optionnelle `EXPO_ACCESS_TOKEN` peut être renseignée si la sécurité avancée Expo Push est activée sur votre compte Expo.

## Modifier le serveur backend à chaud

Vous pouvez modifier l'URL du backend directement depuis l'écran **Compte → Paramètres → Serveur API** dans l'application (ex. `http://10.0.2.2:3000` sur émulateur Android, `http://localhost:3000` sur simulateur iOS, ou votre IP locale sur appareil physique).
