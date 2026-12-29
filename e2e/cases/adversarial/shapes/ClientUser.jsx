import { useLibClient } from "../lib/plain.js";

const Status = ({ client }) => client.name;

// Passes on an object that library elements above it also carry.
export default function ClientUser() {
  const client = useLibClient();
  return (
    <p>
      <Status client={client} />
    </p>
  );
}
