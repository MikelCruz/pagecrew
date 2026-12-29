export default function Noise() {
  return Array.from({ length: 10_050 }, (_, index) => <s key={index} hidden />);
}
