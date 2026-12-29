export default function Button({ variant = "solid", children, ...props }) {
  return (
    <button type="button" className={`button button-${variant}`} {...props}>
      {children}
    </button>
  );
}
