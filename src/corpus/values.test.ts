// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Random, randomFrom, seedHash } from "./prng.js";
import {
  accountNumber,
  amount,
  city,
  creditCard,
  DATE_FORMS,
  dateOfBirth,
  daysBefore,
  diagnosisCode,
  email,
  facilityAddress,
  formatDay,
  isAccountNumber,
  isCity,
  isCreditCard,
  isDateOfBirth,
  isEmail,
  isFacilityAddress,
  isMedicareNumber,
  isMemberId,
  isMrn,
  isNpi,
  isPersonName,
  isPhone,
  isSsn,
  isStreetAddress,
  isZipCode,
  luhn,
  luhnDigit,
  medicareNumber,
  memberId,
  mrn,
  NAME_FORMS,
  npi,
  parseDay,
  person,
  personName,
  phone,
  planCodes,
  procedureCode,
  ssn,
  streetAddress,
  zipCode,
} from "./values.js";
import { CITIES } from "./vocabulary.js";

const CHICAGO = CITIES.find((entry) => entry.city === "Chicago") ?? CITIES[0];
if (CHICAGO === undefined) throw new Error("The city list is empty.");

/** Asserts a property of what a generator makes, over many random streams. */
function always<T>(make: (random: Random) => T, check: (value: T) => void): void {
  fc.assert(
    fc.property(fc.string(), (seed) => {
      const random = randomFrom(seedHash(seed));
      for (let index = 0; index < 20; index += 1) check(make(random));
    }),
    { numRuns: 150 },
  );
}

describe("every generated value passes its validator", () => {
  it("PERSON, in each of the four forms and as a given or a family name alone", () => {
    always(person, (who) => {
      for (const form of NAME_FORMS) expect(isPersonName(personName(who, form))).toBe(true);
      expect(isPersonName(who.given)).toBe(true);
      expect(isPersonName(who.family)).toBe(true);
      expect(who.middle).toMatch(/^[A-Z]$/);
    });
  });

  it("DATE_OF_BIRTH, in each of the five forms", () => {
    always(dateOfBirth, (born) => {
      for (const form of DATE_FORMS) {
        const written = formatDay(born, form);
        expect(isDateOfBirth(written)).toBe(true);
        expect(parseDay(written)).toEqual(born);
      }
    });
  });

  it("STREET_ADDRESS", () => {
    always(streetAddress, (value) => expect(isStreetAddress(value)).toBe(true));
  });

  it("a facility's address", () => {
    always(facilityAddress, (value) => expect(isFacilityAddress(value)).toBe(true));
  });

  it("CITY and ZIP_CODE, with the ZIP in the range of the city's state", () => {
    always(
      (random) => {
        const place = city(random);
        return { place, zip: zipCode(random, place) };
      },
      ({ place, zip }) => {
        expect(isCity(place.city)).toBe(true);
        expect(isZipCode(zip, place)).toBe(true);
      },
    );
  });

  it("PHONE", () => {
    always(
      (random) => phone(random, city(random).areaCode),
      (value) => expect(isPhone(value)).toBe(true),
    );
  });

  it("EMAIL", () => {
    always(
      (random) => email(random, person(random)),
      (value) => expect(isEmail(value)).toBe(true),
    );
  });

  it("US_SSN", () => {
    always(ssn, (value) => expect(isSsn(value)).toBe(true));
  });

  it("CREDIT_CARD", () => {
    always(creditCard, (value) => expect(isCreditCard(value)).toBe(true));
  });

  it("MRN, ACCOUNT_NUMBER, MEMBER_ID and MEDICARE_MBI", () => {
    always(mrn, (value) => expect(isMrn(value)).toBe(true));
    always(accountNumber, (value) => expect(isAccountNumber(value)).toBe(true));
    always(memberId, (value) => expect(isMemberId(value)).toBe(true));
    always(medicareNumber, (value) => expect(isMedicareNumber(value)).toBe(true));
  });

  it("the provider NPI, and the shapes of the decoys", () => {
    always(npi, (value) => expect(isNpi(value)).toBe(true));
    always(procedureCode, (value) => expect(value).toMatch(/^([1-9][0-9]{4}|[AGJQ][0-9]{4})$/));
    always(diagnosisCode, (value) => expect(value).toMatch(/^[A-Z][0-9]{2}(\.[0-9]{1,2})?$/));
    always(planCodes, ({ bin, pcn, group }) => {
      expect(bin).toMatch(/^0[0-9]{5}$/);
      expect(pcn).toMatch(/^[A-Z]{2,4}[0-9]{0,3}$/);
      expect(group).toMatch(/^RX[A-Z0-9]{3,5}$/);
    });
  });
});

describe("every form and scheme turns up", () => {
  const random = randomFrom(seedHash("coverage"));
  const many = <T>(make: (random: Random) => T) => Array.from({ length: 600 }, () => make(random));

  it("writes SSNs dashed, spaced and plain", () => {
    // Act
    const shapes = new Set(many(ssn).map((value) => value.replace(/[0-9]/g, "9")));

    // Assert
    expect([...shapes].sort()).toEqual(["999 99 9999", "999-99-9999", "999999999"]);
  });

  it("writes phones in five forms", () => {
    // Act
    const shapes = new Set(
      many((r) => phone(r, "312")).map((value) => value.replace(/[0-9]/g, "9")),
    );

    // Assert
    expect(shapes.size).toBe(5);
  });

  it("writes cards of 15 and 16 digits, grouped as the brand does", () => {
    // Act
    const shapes = new Set(many(creditCard).map((value) => value.replace(/[0-9]/g, "9")));

    // Assert
    expect([...shapes].sort()).toEqual(["9999 9999 9999 9999", "9999 999999 99999"]);
  });

  it("writes ZIP codes of five and of nine digits, and addresses with units and PO boxes", () => {
    // Act
    const zips = new Set(many((r) => zipCode(r, CHICAGO)).map((value) => value.length));
    const streets = many(streetAddress);

    // Assert
    expect([...zips].sort()).toEqual([10, 5]);
    expect(streets.some((value) => value.startsWith("PO Box "))).toBe(true);
    for (const unit of [", Apt ", ", Unit ", ", #"]) {
      expect(streets.some((value) => value.includes(unit))).toBe(true);
    }
  });

  it("gives a home an apartment or a unit and a facility a suite, never the other way round", () => {
    // Act
    const homes = many(streetAddress);
    const facilities = many(facilityAddress);

    // Assert
    expect(homes.some((value) => value.includes("Suite"))).toBe(false);
    expect(facilities.some((value) => /, Suite [1-9]00$/.test(value))).toBe(true);
    expect(facilities.some((value) => value.startsWith("PO Box "))).toBe(true);
    expect(facilities.some((value) => /Apt|Unit|#/.test(value))).toBe(false);
  });

  it("writes Medicare numbers plain and as 4-3-4, and member ids in every scheme", () => {
    // Act
    const medicare = new Set(many(medicareNumber).map((value) => value.length));
    const members = new Set(
      many(memberId).map((value) => value.replace(/[A-Z]/g, "A").replace(/[0-9]+/g, "9")),
    );

    // Assert
    expect([...medicare].sort()).toEqual([11, 13]);
    expect([...members].sort()).toEqual(["9", "9-9", "A9", "A9-9", "AAA9", "AAA9-9"]);
  });
});

describe("the validators refuse", () => {
  it.each([
    { what: "the SSN from the old wallet card", value: "078-05-1120" },
    { what: "the SSN from the advertisement", value: "219-09-9999" },
    { what: "the counting SSN", value: "123-45-6789" },
    { what: "an SSN of one repeated digit", value: "555-55-5555" },
    { what: "area 000", value: "000-48-1297" },
    { what: "area 666", value: "666-48-1297" },
    { what: "an area of 900 or more", value: "900-48-1297" },
    { what: "group 00", value: "536-00-1297" },
    { what: "serial 0000", value: "536-48-0000" },
    { what: "mixed separators", value: "536-48 1297" },
  ])("$what as an SSN", ({ value }) => {
    // Assert
    expect(isSsn(value)).toBe(false);
  });

  it("accepts the SSN of the fixtures list in its three forms", () => {
    // Assert
    expect(["536-48-1297", "536 48 1297", "536481297"].map(isSsn)).toEqual([true, true, true]);
  });

  it.each([
    { what: "a published test card", value: "4111 1111 1111 1111" },
    { what: "another published test card", value: "3782 822463 10005" },
    { what: "a card that fails the Luhn check", value: "4539 1488 0343 6468" },
    { what: "a card grouped the wrong way", value: "4539148803436467" },
    { what: "a card with an unknown prefix", value: "9539 1488 0343 6460" },
  ])("$what as a card number", ({ value }) => {
    // Assert
    expect(isCreditCard(value)).toBe(false);
  });

  it("accepts the card of the fixtures list", () => {
    // Assert
    expect(isCreditCard("4539 1488 0343 6467")).toBe(true);
  });

  it.each([
    { what: "CMS's sample", value: "1EG4-TE5-MK73" },
    { what: "CMS's sample without hyphens", value: "1EG4TE5MK73" },
    { what: "a first digit of 0", value: "0EG4TE5MK72" },
    { what: "a letter CMS never uses", value: "1SG4TE5MK72" },
    { what: "a digit where a letter belongs", value: "1EG4TE5M472" },
    { what: "hyphens in the wrong places", value: "1EG-4TE5-MK72" },
  ])("$what as a Medicare number", ({ value }) => {
    // Assert
    expect(isMedicareNumber(value)).toBe(false);
  });

  it.each([
    { what: "an exchange that is not 555", value: "(312) 556-0142" },
    { what: "a line outside 0100 to 0199", value: "(312) 555-0242" },
    { what: "an area code that is not on the list", value: "(999) 555-0142" },
    { what: "a form that is not one of the five", value: "312/555/0142" },
  ])("$what as a phone number", ({ value }) => {
    // Assert
    expect(isPhone(value)).toBe(false);
  });

  it("accepts the phone of the fixtures list", () => {
    // Assert
    expect(isPhone("(312) 555-0142")).toBe(true);
  });

  it.each([
    { what: "February 30", value: "02/30/1961" },
    { what: "a year before 1930", value: "03/14/1929" },
    { what: "a year after 2020", value: "2021-03-14" },
    { what: "month 13", value: "13/01/1961" },
    { what: "a month that is not a name", value: "Marzo 14, 1961" },
    { what: "February 29 in a year that is not a leap year", value: "1961-02-29" },
  ])("$what as a date of birth", ({ value }) => {
    // Assert
    expect(isDateOfBirth(value)).toBe(false);
  });

  it("accepts an apartment on a home and a suite on a facility, on the same street", () => {
    // Assert
    expect(isStreetAddress("7245 Old Mill Pl, Apt 9C")).toBe(true);
    expect(isFacilityAddress("7245 Old Mill Pl, Suite 600")).toBe(true);
  });

  it("accepts February 29 in a leap year, in every form", () => {
    // Act
    const written = DATE_FORMS.map((form) => formatDay({ year: 1964, month: 2, day: 29 }, form));

    // Assert
    expect(written).toEqual([
      "02/29/1964",
      "2/29/64",
      "1964-02-29",
      "February 29, 1964",
      "29-FEB-1964",
    ]);
    expect(written.map(isDateOfBirth)).toEqual([true, true, true, true, true]);
  });

  it.each([
    { what: "a ZIP code outside the state's range", check: () => isZipCode("90210", CHICAGO) },
    { what: "a ZIP code of four digits", check: () => isZipCode("6061", CHICAGO) },
    {
      what: "an address on a street that is not on the list",
      check: () => isStreetAddress("12 Main St"),
    },
    {
      what: "a home address with a suite",
      check: () => isStreetAddress("7245 Old Mill Pl, Suite 600"),
    },
    {
      what: "a facility address with an apartment",
      check: () => isFacilityAddress("7245 Old Mill Pl, Apt 9C"),
    },
    { what: "an email on a reserved example domain", check: () => isEmail("jane.doe@example.com") },
    { what: "a name that is not on the lists", check: () => isPersonName("Zaphod Beeblebrox") },
    { what: "a city that is not on the list", check: () => isCity("Gotham") },
    { what: "an NPI that fails its check", check: () => isNpi("1234567890") },
    { what: "an account number of seven digits", check: () => isAccountNumber("1234567") },
    { what: "a member id in no scheme", check: () => isMemberId("AB12345") },
    { what: "a record number of five digits", check: () => isMrn("12345") },
  ])("$what", ({ check }) => {
    // Assert
    expect(check()).toBe(false);
  });
});

describe("daysBefore", () => {
  it.each([
    { what: "no days", from: [2024, 6, 15], count: 0, to: [2024, 6, 15] },
    { what: "days inside a month", from: [2024, 6, 15], count: 14, to: [2024, 6, 1] },
    { what: "into a month of 30 days", from: [2024, 7, 1], count: 1, to: [2024, 6, 30] },
    { what: "into a month of 31 days", from: [2024, 6, 1], count: 1, to: [2024, 5, 31] },
    { what: "into February of a leap year", from: [2024, 3, 1], count: 1, to: [2024, 2, 29] },
    { what: "into February of another year", from: [2023, 3, 1], count: 1, to: [2023, 2, 28] },
    { what: "into the year before", from: [2023, 1, 5], count: 5, to: [2022, 12, 31] },
    { what: "across three months", from: [2025, 3, 31], count: 90, to: [2024, 12, 31] },
    { what: "across a whole leap year", from: [2025, 1, 1], count: 366, to: [2024, 1, 1] },
  ])("goes back $what", ({ from, count, to }) => {
    // Arrange
    const day = ([year = 0, month = 0, date = 0]: number[]) => ({ year, month, day: date });

    // Act
    const reached = daysBefore(day(from), count);

    // Assert
    expect(reached).toEqual(day(to));
  });
});

describe("luhn and amount", () => {
  it("checks, and completes, a number", () => {
    // Assert
    expect(luhn("4539148803436467")).toBe(true);
    expect(luhn("4539148803436468")).toBe(false);
    expect(luhn("")).toBe(false);
    expect(luhnDigit("453914880343646")).toBe("7");
  });

  it.each([
    { cents: 18400, written: "$184.00" },
    { cents: 128450, written: "$1,284.50" },
    { cents: 5, written: "$0.05" },
    { cents: 123456789, written: "$1,234,567.89" },
  ])("writes $cents cents as $written", ({ cents, written }) => {
    // Assert
    expect(amount(cents)).toBe(written);
  });
});
