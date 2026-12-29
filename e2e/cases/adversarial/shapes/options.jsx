const getItemProps = (item) => ({ role: "option", title: item.id });

export default function Options({ items }) {
  return items.map((item) => (
    <button {...getItemProps(item)} key={item.id}>
      {item.id}
    </button>
  ));
}
