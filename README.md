# NEON RUSH 3D

A browser-based 3D arcade racing game built with React, Three.js, TypeScript, and Vite.

## Run locally

1. Install Node.js 22 or newer.
2. Open this project folder in a terminal.
3. Run `npm install`.
4. Run `npm run dev` and open the local URL shown in the terminal.

## Checks

- `npm run lint` — TypeScript check.
- `npm run build` — production build into `dist/`.
- `npm run preview` — preview the production build locally.

## Publish on GitHub Pages

This project includes `.github/workflows/deploy.yml` and is configured with a relative Vite base path for GitHub Pages.

1. Create a new **public** GitHub repository named `neon-rush-3d` (or another name you prefer).
2. Upload all files and folders from this project to the repository root. Keep the `.github/workflows/deploy.yml` file; do not omit hidden folders.
3. Make sure the default branch is named `main`.
4. Open the repository's **Settings → Pages**.
5. Under **Build and deployment → Source**, select **GitHub Actions**.
6. Open the **Actions** tab and wait for **Deploy NEON RUSH 3D to GitHub Pages** to finish successfully.
7. Your game URL will appear in **Settings → Pages**.

Every new push to `main` will trigger another deployment automatically.

## Performance note

Software WebGL renderers use a steady 30 FPS scheduling target instead of the previous GPU-fence wait that could stall each frame. Hardware-accelerated browsers continue using `requestAnimationFrame`.
