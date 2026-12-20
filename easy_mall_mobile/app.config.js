const appJson = require("./app.json");

function getReversedGoogleIosScheme(iosClientId) {
  if (!iosClientId || typeof iosClientId !== "string") return null;
  const trimmed = iosClientId.trim();
  const suffix = ".apps.googleusercontent.com";
  if (!trimmed.endsWith(suffix)) return null;
  const prefix = trimmed.slice(0, -suffix.length);
  if (!prefix) return null;
  return `com.googleusercontent.apps.${prefix}`;
}

module.exports = ({ config }) => {
  const base = appJson.expo || config || {};
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";
  const reversedGoogleScheme = getReversedGoogleIosScheme(iosClientId);

  const schemes = Array.from(
    new Set(
      [
        ...(Array.isArray(base.scheme) ? base.scheme : base.scheme ? [base.scheme] : ["mall"]),
        base.android?.package || "cd.mall.mobile",
        reversedGoogleScheme,
      ].filter(Boolean)
    )
  );

  const existingUrlTypes = Array.isArray(base.ios?.infoPlist?.CFBundleURLTypes)
    ? base.ios.infoPlist.CFBundleURLTypes
    : [];

  const mergedUrlSchemes = Array.from(
    new Set([
      ...schemes,
      ...(base.ios?.bundleIdentifier ? [base.ios.bundleIdentifier] : []),
    ])
  );

  return {
    ...base,
    scheme: schemes,
    ios: {
      ...base.ios,
      infoPlist: {
        ...base.ios?.infoPlist,
        CFBundleURLTypes: [
          ...existingUrlTypes,
          {
            CFBundleURLSchemes: mergedUrlSchemes,
          },
        ],
      },
    },
    extra: {
      ...base.extra,
      ...(process.env.EXPO_PUBLIC_EAS_PROJECT_ID
        ? {
            eas: {
              ...(base.extra?.eas || {}),
              projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID.trim(),
            },
          }
        : {}),
      apiUrl:
        process.env.EXPO_PUBLIC_API_URL ||
        "https://ais-dev-mdeu2vcjvqa2z5dvsbb4hs-762273118549.europe-west1.run.app",
      cloudinaryCloudName: process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "f63hzbo5",
      cloudinaryUploadPreset:
        process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned",
    },
  };
};
