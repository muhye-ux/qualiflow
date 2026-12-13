import { describe, expect, it } from "vitest";
import { invitation, verifyEmail } from "./templates";

describe("email templates", () => {
  it("escapes user-controlled values", () => {
    const e = invitation({ inviterName: "<script>x</script>", organizationName: "A & B", roleNames: ["Quality Officer"],
      url: "https://app.example/invite/abc", expiresInDays: 7 });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("A &amp; B");
    expect(e.text).toContain("https://app.example/invite/abc");
  });
  it("includes the verification link in html and text", () => {
    const e = verifyEmail({ name: "Lena", url: "https://app.example/verify?token=t" });
    expect(e.html).toContain("https://app.example/verify?token=t");
    expect(e.text).toContain("https://app.example/verify?token=t");
  });
});
