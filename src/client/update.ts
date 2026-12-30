/**
 * Whether the URL of a hot update is that of a file, given relative to the Vite root. Vite serves
 * what is outside the root by its absolute path, after `/@fs`.
 */
export function isUpdateOf(url: string, file: string): boolean {
  let path = url.split("?")[0];
  try {
    path = decodeURI(path);
  } catch {
    // A name with a lone "%".
  }
  const parts = file.split("/");
  const inside = parts.filter((part) => part !== "..");
  if (inside.length < parts.length && !path.includes("/@fs/")) return false;
  return path.endsWith(`/${inside.join("/")}`);
}
