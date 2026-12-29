const enabled = false;

export default function Nothing() {
  return enabled ? <p>Enabled</p> : null;
}
