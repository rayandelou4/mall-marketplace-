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
  const base = config || {};
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "";
  const reversedGoogleScheme = getReversedGoogleIosScheme(iosClientId);

  const baseSchemes = Array.isArray(base.scheme)
    ? base.scheme
    : base.scheme
      ? [base.scheme]
      : ["mall"];
  const androidPackage = base.android?.package || "cd.mall.mobile";

  const schemes = Array.from(
    new Set(
      [
        "mall",
        ...baseSchemes.filter((s) => s && s !== androidPackage),
        reversedGoogleScheme,
      ].filter(Boolean)
    )
  );

  return {
    ...base,
    scheme: schemes,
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
        base.extra?.apiUrl ||
        "https://ais-dev-mdeu2vcjvqa2z5dvsbb4hs-762273118549.europe-west1.run.app",
      cloudinaryCloudName: process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME || "f63hzbo5",
      cloudinaryUploadPreset:
        process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET || "easy_mall_unsigned",
    },
  };
};
