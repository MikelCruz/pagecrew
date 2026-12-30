export const withLog = (Wrapped) =>
  function Logged(props) {
    return <Wrapped {...props} />;
  };
