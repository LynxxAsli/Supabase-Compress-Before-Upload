/** Set VITE_REPO_URL in .env (or your host's env settings) to your public GitHub repo. */
export const REPO_URL: string = import.meta.env.VITE_REPO_URL || "https://github.com/LynxxAsli/Supabase-Compress-Before-Upload"
export const SITE_NAME = "Shrinking Big Data"
export const AUTHOR = { name: "John Astley Acer", handle: "LynxxAsli", url: "https://github.com/LynxxAsli" }
/** The raw library file, for "copy it into your app" links. */
export const LIB_RAW_URL = `${REPO_URL.replace("github.com", "raw.githubusercontent.com")}/main/shared/shrink.js`
/** The sister project. */
export const KEEP_AWAKE_URL = "https://supabasekeepawake.vercel.app"
