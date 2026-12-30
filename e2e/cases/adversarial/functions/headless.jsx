// The function is written next to the component that calls it.
export const useRows = () => ({ renderRow: (text) => <p key={text}>{text}</p> });

export const HeadlessRows = ({ renderRow }) => <>{renderRow("headless")}</>;
