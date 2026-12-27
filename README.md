# LLM Deck

A Windows desktop chat workspace for ChatGPT in **Google Chrome Stable on a private Linux host**, Groq, OpenRouter, Ollama and LM Studio. Choose the provider inside the message box.

**0.3.0 preview** · [Windows downloads](https://github.com/syphonrr-glitch/LLM-Deck/releases)

## Get started

1. Download the Windows x64 installer or portable executable. Both use the same Windows profile for settings and history. These preview builds are unsigned.
2. Open the provider menu in the message box. Use your own Groq API key, connect OpenRouter in your browser or paste a key, or start a local model server. Choose **Load models**, then select a model. Ollama uses port 11434 and LM Studio uses 1234 on this PC.
3. ChatGPT requires the private Linux service below. The release contains no shared server, account or credentials.

### Getting around

Use **Ctrl+N** for a new chat or **Ctrl+K** to search titles in the sidebar. The top bar switches between dark and light themes. Collapse the sidebar for more room. The four shortcuts below the composer add a starting phrase to your draft. You can edit it before sending. The provider menu stays in the composer.

### Continue a ChatGPT conversation

Connect to your account, then select a title under **Pinned** or **Recent**. The selected thread opens inside LLM Deck. A reply goes to that same conversation. If the active page changes unexpectedly, select the title again before sending. Choosing a thread never resends its transcript as a new prompt.

**Load older chats** asks the site for another batch of titles. **Ctrl+K** filters loaded titles. Use the refresh icon beside **Chats** to pick up changes from another device. Long threads open at their most recent messages. **Load earlier messages** reads another page of text. Only conversations linked in the current ChatGPT workspace sidebar are available. Archived chats, non-text attachments, branches, and messages the website has not loaded may be missing. **On this PC** contains separate local and API conversations.

### Working with files

**Attach** adds text files up to 50 KB to a draft. Review and shorten large drafts before sending.

**Images use ChatGPT only.** Choose ChatGPT, then attach a JPEG, PNG or WebP file or paste a single image with **Ctrl+V** in the composer. Review the preview and optionally type a message. **Remove** discards the preview. **Send** transfers the image to your private host and uploads it to ChatGPT. Images are converted to PNG locally and must fit within 11 MB and 24 megapixels. Images are never described or sent by a different provider.

If uploads are unavailable or LLM Deck cannot confirm the attachment, it stops and keeps your draft. Check the site with **Show Chrome** before retrying. An attachment can reach ChatGPT before the message is submitted. Remove any existing draft there first.

**Work** requests a complete Markdown draft. For API and local providers, use **Save as file** to review the destination. This preview does not execute AI-generated terminal commands or edit folders autonomously. ChatGPT's own tools depend on what the site makes available.

### ChatGPT on your own server

This is an experimental website integration. Site changes, provider restrictions or sign-in challenges can prevent a connection. Use only with a personal Linux account on a host you control. A server administrator could access the signed-in browser and anything typed into it. Never offer this as a shared login service.

The current host target is Ubuntu x86-64 with systemd user services, Node.js 22+, npm, Google Chrome Stable from Google’s Linux package, OpenSSH, xauth, mcookie, X11 keyboard data, Python 3 with python3-dbus, at-spi2-core, libxtst6 and libxmu6. It needs an unused display 94, a working Chrome sandbox and access to the Ubuntu package repositories. The service uses a private Unix socket for its display. No public VNC or browser debugging port is required.

From a checkout on Linux, install the helper as the intended SSH user.

```sh
install -d -m 700 "$HOME/.local/share/llm-deck"
cp nova/agent.cjs nova/desktop.py nova/notices.cjs nova/package.json nova/install.sh "$HOME/.local/share/llm-deck/"
bash "$HOME/.local/share/llm-deck/install.sh"
```

The helper unpacks TigerVNC, xclip and libxcvt privately and installs the Playwright driver. The server administrator should configure the user service manager to keep running after SSH disconnects if saved sessions need to stay online. Verify your host fingerprint and key-based Windows OpenSSH connection before using LLM Deck. Set the host, username and identity file in **Connection settings**.

1. Choose **ChatGPT** and **Connect ChatGPT**. The window shows the remote Google Chrome page. Log in directly on the service and finish verification. Use only a trusted host. Clipboard sharing is off.
2. **Select Done.** LLM Deck checks the signed-in page, sends “Reply with OK.” in a new chat using the Linux desktop accessibility interface and checks the new response. This uses your ChatGPT allowance and can appear in history. The site should be in English with the sidebar expanded and an empty composer. A site challenge requires your attention in Chrome. If you manually verify a reply after a failed test, you can confirm that separately.
3. **Optional automatic test.** Select **Test with Playwright** to reopen the same dedicated profile in Google Chrome with Playwright. It checks for signed-in controls, sends one “Reply with OK.” message and looks for a completed answer. The test uses your ChatGPT allowance and can appear in history. A site verification screen can prevent this mode from working. If so, select **Normal Chrome** for manual use. Complete any verification on the site yourself. LLM Deck cannot resolve challenges on your behalf.
4. Choose **Yes, save account** to keep this profile on your server, or **No, use once** to close and remove it at the end of this session. An abrupt disconnect can take around two minutes to clean up. Force-stopping the server may leave files until the next launch. Signing in again can be required after expiry or a reboot. A local label is for your convenience.
5. Chrome is hidden after verification and when reconnecting. Select a previous title to continue it or send from the welcome screen to start fresh. **New chat** starts a fresh conversation. **Show Chrome** reopens the page for sign-in, verification or reviewing the site directly. **Hide Chrome** disconnects the video view while leaving the server session running. Sending from LLM Deck hides it too. If a response cannot be confirmed, check the site before retrying to avoid a duplicate.
6. **Forget account** closes the remote browser and removes the app’s dedicated profile. ChatGPT’s own history is separate. Signing out of Google or ChatGPT and managing devices on those sites remains under your control.

If verification fails, return to login or open a new, empty ChatGPT conversation. Google may restrict some browsers. Do not disable browser security features. See [Google sign-in help](https://support.google.com/accounts/answer/7675428) and [ChatGPT login help](https://help.openai.com/en/articles/7426629-why-cant-i-log-in-to-chatgpt).

### Storage and limits

- OpenRouter and Groq keys use Electron safeStorage on Windows. The app keeps API conversations, settings and local account labels in the Windows user profile. API conversations are plain JSON. Treat this directory as private. OpenRouter sign-in uses a temporary loopback callback and PKCE.
- While connected, LLM Deck reads conversation titles from the signed-in sidebar. It loads text for the thread you select. The Windows client keeps ChatGPT titles and messages in memory and excludes them from its local history file. The Linux helper uses the dedicated X display’s clipboard temporarily for a draft, checks it before sending and does not sync the Windows clipboard. Copy actions explicitly write to the Windows clipboard. LLM Deck does not export browser cookies or copy the conversation into API history. A full-context notice may open a fresh chat when the site explicitly offers one. This does not transfer all context across ChatGPT sessions. API and local chats keep their visible history while sending a bounded portion for each request.
- Only after the optional Playwright test passes, the host looks for specific English system alerts. When it recognises a limited upload, a small crop of the alert can be held briefly in server memory. Choose **Save warning** to save it locally. Alerts that use other layouts or languages can be missed. A rate limit never triggers an automatic switch to a paid provider. In regular Chrome, use **Show Chrome** for site notices.
- Use the live browser in keeping with [OpenAI’s terms](https://openai.com/policies/terms-of-use/). LLM Deck is independent and is not an official client.

## Development

Windows x64 with Node.js 22 or newer, npm and OpenSSH.

```sh
npm ci
npm run check
npm start
npm run dist
```

The build generates icons from `icon.cjs` and writes `LLM-Deck.exe` and `LLM-Deck-Setup.exe` to `dist`. The portable executable still uses Windows application data. Run the app with `--connect` to open the configured server session immediately.

The desktop uses Electron and noVNC. The Linux helper uses Playwright’s Chrome driver with the installed Google Chrome Stable binary. Dependencies retain their respective licenses. See [noVNC](https://github.com/novnc/noVNC) for its MPL-2.0 source and license.
