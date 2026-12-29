function Dot(props) {
  return <i {...props}>dot</i>;
}

export default function Both({ rest }) {
  return (
    <div {...rest} key="outer">
      <Dot {...rest} key="inner" />
    </div>
  );
}
