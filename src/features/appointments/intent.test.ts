import { describe, it, expect } from "vitest";
import { bookingHref, consumeBooking } from "./intent";
const id = "11111111-1111-4111-8111-111111111111",
  slug = "clinic-" + id;
describe("public booking intent", () => {
  it("carries only validated public identifiers and clears the fragment before auth", () => {
    const calls: unknown[][] = [];
    const result = consumeBooking(
      { hash: "#book=" + slug + "/" + id, pathname: "/app/", search: "" },
      { replaceState: (...args) => calls.push(args) },
    );
    expect(result).toEqual({ clinicSlug: slug, slotId: id });
    expect(calls).toEqual([[null, "", "/app/"]]);
    expect(bookingHref("en", slug, id)).toBe("/app/#book=" + slug + "/" + id);
  });
  it("rejects invented timing/identity or mixed private invitation data", () => {
    for (const hash of [
      "#book=",
      "#book=" + slug + "/" + id + "/1800000000000",
      "#book=" + slug + "/" + id + "&patientId=1",
      "#book=" + slug + "/" + id + "#invite=secret",
      "#book=private/" + id,
    ]) {
      const calls: unknown[][] = [];
      expect(
        consumeBooking(
          { hash, pathname: "/app/", search: "" },
          { replaceState: (...args) => calls.push(args) },
        ),
      ).toEqual({ invalid: true });
      expect(calls).toHaveLength(1);
    }
    expect(
      consumeBooking(
        { hash: "#invite=private", pathname: "/app/", search: "" },
        {
          replaceState: () => {
            throw Error("must not touch invitation");
          },
        },
      ),
    ).toBeNull();
  });
});
