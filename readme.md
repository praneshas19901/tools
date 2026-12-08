# 🛠️ Web Utilities & Trackers Portal

[![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20HTML5-brightgreen.svg)](#-compatibility--recommended-hardware)
[![Privacy](https://img.shields.io/badge/Data%20Privacy-100%25%20Local*-success.svg)](#-privacy--safety-first)
[![License: Open Source & Free](https://img.shields.io/badge/License-Open%20Source%20%26%20Free-brightgreen.svg)](https://opensource.org/licenses)

Welcome to the **Tools Portal** repository! This is a collection of lightweight, single-page web applications and trackers built with modern HTML5, Tailwind CSS, and vanilla JavaScript libraries.

---

<div align="center">

### 🌐 LIVE DEMO & PORTAL HUB

Access these tools and trackers live directly in your browser:

<br />

<a href="https://praneshas19901.github.io/tools">
  <img src="https://img.shields.io/badge/🚀_LAUNCH_TOOLS_PORTAL_HUB-238636?style=for-the-badge&logo=github&logoColor=white" alt="Launch Tools Portal Hub" />
</a>

<sub>*(Tip: Hold <b>Ctrl</b> / <b>Cmd</b> while clicking to open in a new tab)*</sub>

</div>



---

## 💡 Core Philosophy

> *"Software should be simple, lightweight, safe, and completely transparent."*

This repository was created out of a firm belief in **altruism, minimalism, and digital privacy**. All applications are engineered to be zero-bloat, ultra-fast, visually intuitive, and strictly respectful of your personal data. There is no paid licensing ever, and please do not sell this based on licensing elsewhere - please respect open source and free software and respect our integrity.

---

## ⚡ Deployment, Local Use & Hosting

You have total control over how and where you run these tools:

| Deployment Method | Setup Instructions |
| :--- | :--- |
| 💻 **Run Locally** | Download or clone this repository and double-click any `.html` file. No local web server or `npm install` required! |
| 🌐 **Self-Hosting** | Clone the repository and push to your favorite static host (**Cloudflare Pages**, **GitHub Pages**, **Vercel**, **Netlify**). |

> [!WARNING]
> ### ⚠️ Usage Policy & Bandwidth Warning
> Please respect the hosted live demo site. **Do not abuse, overload, or waste server bandwidth.**
> 
> GitHub Pages enforces strict bandwidth soft limits (*~100 GB per month*). Excessive traffic or automated testing can trigger these limits and cause temporary suspension or throttling of the hosted portal. If you plan to use these tools heavily or for team operations, please clone the repository and host your own instance!

---

## 🔒 Privacy & Safety First

```
+-------------------------------------------------------------------+
|                        YOUR LOCAL BROWSER                         |
|  +--------------------+   +--------------------+   +-----------+  |
|  | Kanban Task Engine |   | Workout & Health   |   | Daily Log |  |
|  +--------------------+   +--------------------+   +-----------+  |
|            |                        |                    |        |
|            +------------------------+--------------------+        |
|                                     v                             |
|                        [ Browser LocalStorage ]                   |
+-------------------------------------------------------------------+
                                  X  (No Data Leaves Browser)
                       [ External Servers / Trackers ]
```

- 🛡️ **100% Client-Side Storage**: Unless explicitly stated otherwise, **no user data is tracked, transmitted, or stored on external servers**. All your logs, notes, and metrics remain entirely within your browser's `LocalStorage`. * Note - Some apps store data in external DB services like Supabase or neon DB.
- 🔑 **Complete Data Ownership**: Your data belongs solely to you. Managing local JSON file exports might carry a minor learning curve, but it guarantees full control over your sensitive information. In the case of DB based application use your own database connection  -supabase or neon DB. The DB based connections handle unnecessary management of JSON file with export and import aross all your devices - Desktop/Laptop/Smartphones/Tablets.
- 🔓 **Open & Unrestricted**: You are free to inspect, clone, fork, or adapt these files locally on your own machine.

---

## ⚠️ Security Disclaimer

These HTML applications receive ongoing security patching and hardening against common web exploits, including cross-site scripting (XSS), cross-site request forgery (CSRF), SQL injection (SQLi), and similar risks where they are applicable. However, no detailed or comprehensive security audit has been performed, and the repository does not cover every possible exploit or vulnerability.

The software is provided **as-is**, without guarantees or warranties of any kind. Users are responsible for evaluating whether it is suitable for their intended use and for securing their own deployments, browser environment, database configuration, credentials, and data.

If you discover an exploit, security issue, or known CVE affecting these applications, please [open a GitHub issue](https://github.com/praneshas19901/tools/issues) so it can receive attention. Please do not include passwords, private keys, sensitive personal data, or confidential production information in a public issue. For a sensitive vulnerability, use GitHub's private vulnerability reporting feature if it is enabled for this repository.

---

## 💻 Compatibility & Hardware Recommendations

🔑 - **File System Access API** required to be supported by your browser. Should work fine on Firefox\Chrome\Edge\Brave. Check if your browser supports this - read more at [File System Access API](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access).

| Feature | Details | Status |
| :--- | :--- | :---: |
| 📱 **Mobile Responsiveness** | Fully responsive interface optimized for smartphones on the go. Note - File System Access API not supported on Brave Browser (Android) but works fine on Google Chrome - Apps are being re-developed to store data in Supabase or Neon DB, apps work best for larger screens - not extensively tested on small screens. | ✅ Supported |
| 🖥️ **Optimal Screen View** | Large display (laptop/desktop) recommended for maximum dashboard clarity. | 🌟 Recommended |
| 🪟 **Tested Platform** | Extensively tested and verified for smooth performance on **Windows OS**. | ✅ Verified |
| 🐧 **Cross-Platform** | These should work fine on any platform as they run in browsers - no extensive testing done - should work fine for Linux, macOS, and mobile OS versions. Note - use chromium based browsers on Linux to have proper File System Access API support  | ✅ Supported |

---

## 🚀 Available Tools & Applications

Below is an overview of the tools currently available in this repository:

| Status | Tool Name | Category | Key Capabilities |
| :---: | :--- | :--- | :--- |
| 🟢 | ⏱️ **Progress Timers** | `Productivity` | Run multiple independent progress timers with labels, target durations, start/pause/stop/reset controls, ten color choices, and drag-and-drop ordering. Timer settings and progress are saved in browser IndexedDB and persist across refreshes. |
| 🟢 | 📋 **Project Tracker V2** | `Productivity` | Plan projects, milestones and tasks with browser-side end-to-end encryption and encrypted Neon sync; see the privacy notes below. |
| 🟢 | 📋 **Kanban Task Tracker** | `Productivity` | Priority lane management, visual task statuses, and workflow bottleneck tracking. |
| 🟢 | 🥗 **Calorie Tracker** | `Nutrition` | Advanced macro logging powered by Supabase RLS with interactive calorie goal visualizations. - Note: This requires your own neon DB or supabase DB connection - please provision your own.|
| 🟢 | 📅 **Daily Tracker** | `Routines` | Daily routine scheduling, task checklists, notes, and date-based completion history. |
| 🟢 | 🩺 **Health Tracker** | `Clinical` | Monitor vital metrics (blood pressure, pulse rate, blood glucose) with clinical ranges. |
| 🟢 | 🏋️ **Workout Tracker** | `Fitness` | Log strength sessions, set rep/weight targets, and track progressive overload. |
| 🟢 | 🎓 **Certifications Tracker** | `Education` | Milestone tracking for degrees and professional credentials with custom notes and reset options. |

*Legend: 🟢 Production Ready & Offline Local | 🟡 Active Development (Cloud Synced)*

---

## 🛠️ Tech Stack & Architecture

- **Frontend Core**: Standard HTML5 & Modern ES6+ JavaScript
- **Styling**: Tailwind CSS (CDN-loaded in some tools; Daily Tracker uses local assets)
- **UI Assets**: FontAwesome icon library (Daily Tracker loads it locally). The bundled Inter fonts are copyright 2016 The Inter Project Authors and distributed under the [SIL Open Font License 1.1](assets/OFL.txt).
- **Persistence**: Local JSON file through File system access API \ Browser `LocalStorage` and `IndexedDB` APIs (offline-first; Progress Timers uses IndexedDB)
| 🟢 | 📋 **Project Tracker V2** | `Productivity` | Plan projects, milestones and tasks with browser-side end-to-end encryption and encrypted Neon sync; see the privacy notes below. |

---

## Daily Tracker

`dailytracker.html` loads its Tailwind JavaScript, Font Awesome, Inter stylesheet and font files, and favicon from the repository's local `assets/` directory. The GitHub Pages deployment workflow publishes that directory alongside the HTML files, so the app does not need external URLs to load these assets.

Security Tightening - XSS and CSRF : Values loaded from the task and tracker JSON files are HTML-escaped before rendering, and values passed through generated event handlers are encoded for both JavaScript and HTML contexts to reduce XSS risk. The app also waits for the user to click **Connect Data Folder** or **Restore Folder Access** before accessing the saved folder; visiting the page alone does not read or create files.

This is a static, client-side app with no backend endpoint, cookies, or network requests, so conventional server-side CSRF tokens do not apply. Folder access and file changes happen through the app after user interaction.

## Project Tracker V2

The repository includes the end-to-end encrypted Project Tracker V2:

- **[Open Project Tracker V2 — End-to-End Encrypted](https://praneshas19901.github.io/tools/project-tracker-v2.html)**

### V2 data privacy

V2 encrypts the complete project workspace in the browser before it is sent to Neon. It uses AES-256-GCM for workspace encryption and Argon2id to derive a key that wraps a random data-encryption key. The Neon database stores the encrypted workspace and wrapped key metadata, with row-level security scoped to the signed-in account. Under this design, database administrators do not have the passphrase or unwrapped key needed to decrypt workspace contents.

Sign-in credentials and the encryption passphrase are separate. On first use, click **Cloud Sign in**, complete sign-in or sign-up if enabled by the Neon Auth configuration, then create an encryption passphrase of at least 14 characters with at least one punctuation mark or symbol. On later visits, sign in and unlock the vault with that passphrase. Tracker editing controls remain inactive until authentication and vault unlock are complete.

**Demo warning:** Use test/demo data only. Do not enter real or confidential information on the hosted demo. V2 has not been independently audited. Encryption does not protect against malicious or compromised JavaScript served by the site, XSS, hostile browser extensions, or compromised devices. Neon still sees account identity, ciphertext size, timestamps, and access patterns. Losing the encryption passphrase means the encrypted workspace cannot be recovered; V2 has no recovery flow.

V2 supports JSON import and export through the browser File System Access API while the vault is unlocked. Imported projects are encrypted before cloud upload. Exported JSON is deliberately unencrypted and stored in the local file you select, outside the E2EE protection.

### V2 setup

For your own deployment, enable Neon Auth and the Neon Data API, then run [`db/project-workspaces-e2ee-v2.sql`](db/project-workspaces-e2ee-v2.sql) in the target database. Configure `NEON_AUTH_URL` and `NEON_DATA_API_URL` as GitHub Actions secrets; the deployment workflow injects them into the V2 page. These are public endpoint URLs, not database credentials. See the [V2 setup and security notes](docs/project-tracker-e2ee-v2.md).

Sign-up availability is controlled by Neon Auth. It may be disabled on the hosted demo; use your own Neon project if you need to create accounts.
## Calorie Tracker

Unlike the local-first applications, **Calorie Tracker** utilizes [Supabase](https://supabase.com/) for backend data synchronization across devices. Your data remains strictly privatized using **Row Level Security (RLS)**—ensuring only authenticated owners can access their records. If you use the Calorie Tracker application on the demo site directly - signup has been disabled at supabase , so use your own supabase connection. Those trying to clone this app and managing it change the ENV_SUPABASE_URL in the app code to your specific supabase project URL . SUPABASE_ANON_KEY is optional - always use RLS with authenticated users only in RLS policies,   I use a GitHub workflow action to replace these variables with actual values for github pages deployment.

## 🤝 Feedback, Feature Requests & Contact

Your feedback drives continuous refinement! If you encounter bugs, have questions, or want to suggest new features:

- 🐛 **GitHub Issues**: [Open an Issue](https://github.com/praneshas19901/tools/issues) in this repository.
- 📬 **Direct Email**: Reach out anytime at:
  - 📧 `pranesh.sathyanarayan@outlook.com`
  - 📧 `praneshas19901@gmail.com`

---

<div align="center">
  <sub>Built with care for simplicity and data privacy. Feel free to clone, customize, and make these tools your own!</sub>
</div>
