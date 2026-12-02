# Share Intent references

Expo's official Sharing docs document Android receiving support with the `expo-sharing` config plugin and `useIncomingShare()` hook. Configure `android.enabled`, `singleShareMimeTypes: ["image/*"]`, and `multipleShareMimeTypes: ["image/*"]`; the capability takes effect in a new native build, not Expo Go.

Sources:
- https://docs.expo.dev/versions/latest/sdk/sharing/
- https://github.com/expo/expo/blob/main/docs/pages/versions/unversioned/sdk/sharing.mdx

The current project uses Expo SDK 58 and its installed `expo-sharing` package exposes `useIncomingShare`, `resolvedSharedPayloads`, `clearSharedPayloads`, and the resolved payload fields `contentType`, `contentUri`, and `originalName`.
