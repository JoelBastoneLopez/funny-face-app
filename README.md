<div align="center">
  <img src="./public/logo.png" alt="Funny Face Studio Logo" width="84" height="84" />
  <h1>Funny Face Studio</h1>
  <p>
    <strong>AI-powered face placement & compositing studio for custom event templates.</strong>
  </p>
  <p>
    Built with Next.js, React Konva, and local browser-based facial recognition — zero server uploads, instant 1:1 print-ready exports.
  </p>
</div>

---

## ✨ Key Features

- **Automatic Template Slot Detection:** Upload PNGs with alpha cutouts or JPGs with dark face placeholders; the engine automatically scans and maps every character slot.
- **Client-Side AI Facial Alignment:** Powered by `face-api.js` (`SSD Mobilenetv1` + 68-point facial landmarks) to detect eyes, nose bridge, and head tilt angle—auto-rotating and centering faces inside each slot.
- **100% Private & Local Processing:** All photos and templates stay strictly inside the user's browser memory. Nothing is uploaded to external servers.
- **Pivot-Locked Interactive Canvas:** Built on `Konva.js` with a face-centered transformation anchor so scaling and rotation happen symmetrically around the center of the face.
- **Multi-Sheet Workflow & Drag-and-Drop:** Manage multiple template sheets in parallel, batch-fill all characters in one click, or drag individual photos onto specific characters.
- **Full-Resolution 1:1 PNG Export:** Downloads composite sheets at their native pixel dimensions regardless of current viewport zoom (`5%`–`300%`).

---

## 🛠️ Tech Stack

- **Framework:** [Next.js](https://nextjs.org/) (App Router) & React
- **Canvas & Transform Engine:** [Konva.js](https://konvajs.org/) & `react-konva`
- **AI Face Detection:** [face-api.js](https://github.com/justadudewhohacks/face-api.js)
- **Styling & Icons:** Tailwind CSS & [Lucide Icons](https://lucide.dev/)

---

## 🚀 Getting Started

1. **Install dependencies:**
   ```bash
   npm install --legacy-peer-deps