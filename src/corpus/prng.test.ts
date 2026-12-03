// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import { describe, expect, it } from "vitest";
import { randomFrom, seedHash, streamFor, streamKey } from "./prng.js";

// Pinned: the hash and the generator are part of the generator's output, so a change to
// any of these must bump GENERATOR_VERSION and the pinned digests.
const PINNED_EMPTY = [2764511298, 383830722, 2140978877, 3190741343];
const PINNED_KEY = [833265331, 1153416442, 3387416161, 2567865155];
const PINNED_UNICODE = [2366714963, 6977276, 4048094820, 2602352357];
const PINNED_NUMBERS = [1937801632, 3848303914, 681061063, 1702797988];

describe("streamKey", () => {
  it("is a JSON array of the seed, the profile, the index and the stream", () => {
    // Act
    const key = streamKey({ seed: "1", profile: "us-medical", index: 7, stream: "content" });

    // Assert
    expect(key).toBe('["1","us-medical",7,"content"]');
  });

  it("puts the entity id fifth for a character model", () => {
    // Act
    const key = streamKey({
      seed: "dev",
      profile: "us-medical",
      index: 0,
      stream: "regroup",
      entity: "e3",
    });

    // Assert
    expect(key).toBe('["dev","us-medical",0,"regroup","e3"]');
  });

  it("keeps a seed that looks like the rest of a key apart from it", () => {
    // Act
    const plain = streamKey({ seed: 'a","b', profile: "us-medical", index: 0, stream: "content" });
    const other = streamKey({ seed: "a", profile: 'b","us-medical', index: 0, stream: "content" });

    // Assert
    expect(plain).not.toBe(other);
  });
});

describe("seedHash", () => {
  it.each([
    { key: "", words: PINNED_EMPTY },
    { key: '["1","us-medical",0,"content"]', words: PINNED_KEY },
    { key: "Søren \u{1F600}", words: PINNED_UNICODE },
  ])("gives the pinned words for $key", ({ key, words }) => {
    // Act
    const hash = seedHash(key);

    // Assert
    expect(hash).toEqual(words);
  });

  it("gives four unsigned 32-bit words", () => {
    // Act
    const hash = seedHash("dev");

    // Assert
    expect(hash).toHaveLength(4);
    for (const word of hash) {
      expect(Number.isInteger(word)).toBe(true);
      expect(word).toBeGreaterThanOrEqual(0);
      expect(word).toBeLessThan(2 ** 32);
    }
  });

  it("changes about half of its bits when one character of the key changes", () => {
    // Arrange
    let flipped = 0;
    const pairs = 200;

    // Act
    for (let index = 0; index < pairs; index += 1) {
      const a = seedHash(`key-${index}`);
      const b = seedHash(`key-${index}x`);
      for (let word = 0; word < 4; word += 1) {
        let difference = ((a[word] ?? 0) ^ (b[word] ?? 0)) >>> 0;
        while (difference !== 0) {
          flipped += difference & 1;
          difference >>>= 1;
        }
      }
    }

    // Assert
    const share = flipped / (pairs * 128);
    expect(share).toBeGreaterThan(0.45);
    expect(share).toBeLessThan(0.55);
  });

  it("gives every one of 20,000 keys a different hash", () => {
    // Act
    const seen = new Set<string>();
    for (let index = 0; index < 20_000; index += 1) {
      seen.add(
        seedHash(streamKey({ seed: "dev", profile: "us-medical", index, stream: "content" })).join(
          ",",
        ),
      );
    }

    // Assert
    expect(seen.size).toBe(20_000);
  });
});

describe("a random stream", () => {
  it("gives the pinned first numbers for a key", () => {
    // Arrange
    const random = streamFor({ seed: "1", profile: "us-medical", index: 0, stream: "content" });

    // Act
    const numbers = [random.next(), random.next(), random.next(), random.next()];

    // Assert
    expect(numbers).toEqual(PINNED_NUMBERS);
  });

  it("gives the same numbers again from the same state, and others from another", () => {
    // Arrange
    const draw = (seed: string) => {
      const random = streamFor({ seed, profile: "us-medical", index: 3, stream: "layout" });
      return Array.from({ length: 50 }, () => random.next());
    };

    // Act
    const first = draw("dev");
    const second = draw("dev");
    const other = draw("dev2");

    // Assert
    expect(second).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("keeps below, between and pick inside their bounds, and reaches every value", () => {
    // Arrange
    const random = randomFrom(seedHash("bounds"));
    const seen = { below: new Set<number>(), between: new Set<number>(), pick: new Set<string>() };

    // Act
    for (let index = 0; index < 2000; index += 1) {
      seen.below.add(random.below(7));
      seen.between.add(random.between(3, 6));
      seen.pick.add(random.pick(["a", "b", "c"]));
    }

    // Assert
    expect([...seen.below].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([...seen.between].sort()).toEqual([3, 4, 5, 6]);
    expect([...seen.pick].sort()).toEqual(["a", "b", "c"]);
  });

  it("is true about as often as the probability says, never at 0 and always at 1", () => {
    // Arrange
    const random = randomFrom(seedHash("chance"));
    let hits = 0;
    let never = 0;
    let always = 0;

    // Act
    for (let index = 0; index < 20_000; index += 1) {
      if (random.chance(0.25)) hits += 1;
      if (random.chance(0)) never += 1;
      if (random.chance(1)) always += 1;
    }

    // Assert
    expect(hits / 20_000).toBeGreaterThan(0.23);
    expect(hits / 20_000).toBeLessThan(0.27);
    expect(never).toBe(0);
    expect(always).toBe(20_000);
  });

  it("draws once for a chance whatever the probability, so later draws do not move", () => {
    // Arrange
    const a = randomFrom(seedHash("draws"));
    const b = randomFrom(seedHash("draws"));

    // Act
    a.chance(0);
    b.chance(0.9);

    // Assert
    expect(a.next()).toBe(b.next());
  });

  it("samples different items, and makes text from its alphabet", () => {
    // Arrange
    const random = randomFrom(seedHash("sample"));

    // Act
    const sampled = random.sample([1, 2, 3, 4, 5], 3);
    const all = random.sample([1, 2, 3], 9);
    const text = random.text("AB", 40);

    // Assert
    expect(new Set(sampled).size).toBe(3);
    expect([...all].sort()).toEqual([1, 2, 3]);
    expect(text).toMatch(/^[AB]{40}$/);
  });
});
