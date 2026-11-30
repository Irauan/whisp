# Checklist: Electron

## Process model

- The main process owns the app lifecycle, the windows and the native APIs. A renderer is a web page with no direct Node or Electron access.
- A preload script is the only bridge. It exposes named functions through `contextBridge`, never `ipcRenderer` itself or its event objects.
- Put untrusted, heavy or crash-prone work in a utility process, not in the main process.

## Security

- Keep context isolation and the sandbox on in every renderer. Keep Node integration off.
- Never turn off `webSecurity`, and never turn on `allowRunningInsecureContent`, experimental features or Blink features.
- Set a strict Content-Security-Policy, such as `script-src 'self'`.
- Load local pages through a custom protocol, not `file://`. Load remote content only over HTTPS or WSS.
- Limit navigation and new windows to known targets. Compare parsed origins, not string prefixes.
- Never pass untrusted text to `shell.openExternal`.
- Validate the sender of each IPC message in the main process, and validate its input.
- Set a permission request handler for each session that loads remote content.
- Turn off each fuse the app does not need, such as `runAsNode`.
- Stay on a supported Electron version.
