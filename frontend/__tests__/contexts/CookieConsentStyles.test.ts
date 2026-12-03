import postcss, { type AtRule, type Rule } from "postcss";
import tailwindcss from "tailwindcss";
import { describe, expect, it } from "vitest";
import tailwindConfig from "../../tailwind.config";

describe("cookie consent production styles", () => {
  it("generates the context-only positioning, spacing, and responsive width utilities", async () => {
    // Scan the real source paths: injecting these classes here would hide the regression.
    const { root } = await postcss([tailwindcss(tailwindConfig)]).process(
      "@tailwind utilities;",
      { from: undefined }
    );

    for (const { selector, property, value, media } of [
      { selector: ".bottom-0", property: "bottom", value: "0px" },
      { selector: ".pb-4", property: "padding-bottom", value: "1rem" },
      {
        selector: ".sm\\:min-w-48",
        property: "min-width",
        value: "12rem",
        media: "(min-width: 640px)",
      },
    ]) {
      const rules: Rule[] = [];
      root.walkRules(selector, (rule) => {
        rules.push(rule);
      });
      expect(rules, `Missing generated utility: ${selector}`).toHaveLength(1);
      const rule = rules[0]!;
      const values: string[] = [];
      rule.walkDecls(property, (declaration) => {
        values.push(declaration.value);
      });
      expect(values).toEqual([value]);
      if (media) {
        expect(rule.parent?.type).toBe("atrule");
        expect(rule.parent as AtRule).toMatchObject({ name: "media", params: media });
      } else {
        expect(rule.parent?.type).toBe("root");
      }
    }
  });
});
