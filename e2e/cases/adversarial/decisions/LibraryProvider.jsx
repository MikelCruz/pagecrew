import { LibClientProvider } from "../lib/plain.js";

const client = { name: "client" };

export default function LibraryProvider({ children }) {
  return <LibClientProvider client={client}>{children}</LibClientProvider>;
}
