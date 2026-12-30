import { describe, expect, it } from "vitest";
import { isUpdateOf } from "./update";

describe("isUpdateOf", () => {
  it.each([
    ["/src/components/Step.jsx", "src/components/Step.jsx"],
    ["/app/src/components/Step.jsx?t=123", "src/components/Step.jsx"],
    ["/@fs/Users/x/repo/shared/ui/Button.jsx", "../shared/ui/Button.jsx"],
    ["/@fs/Users/x/repo/shared/ui/Button.jsx", "../../shared/ui/Button.jsx"],
    ["/src/My%20Card.jsx", "src/My Card.jsx"],
    ["/src/100%.jsx", "src/100%.jsx"],
  ])("matches %s with %s", (url, file) => {
    expect(isUpdateOf(url, file)).toBe(true);
  });
  it.each([
    ["/src/components/Logo.jsx", "src/components/Step.jsx"],
    ["/src/components/BigStep.jsx", "components/Step.jsx"],
    ["/src/shared/ui/Button.jsx", "../shared/ui/Button.jsx"],
  ])("does not match %s with %s", (url, file) => {
    expect(isUpdateOf(url, file)).toBe(false);
  });
});
