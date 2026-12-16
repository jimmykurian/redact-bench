// Copyright (c) Jimmy Kurian 2026. Licensed under the Apache License, Version 2.0.

// A support ticket (docs/reference/generator.md): the customer's message, an agent's reply
// and the customer's answer. A header with the ticket number, the customer's name, email
// and username; an order number and product codes; a sign-in log line with an IP address
// and a time; the agent's name; the customer's given name in the reply; a card or account
// number pasted into a message in about a third; an error code and an app build number.

import {
  type Block,
  type DocumentModel,
  decoy,
  entity,
  FIELD_STYLES,
  fields,
  type Inline,
  lines,
  type Mark,
  neutral,
} from "../../model.js";
import type { Random } from "../../prng.js";
import {
  accountNumber,
  amount,
  buildNumber,
  creditCard,
  daysBefore,
  email,
  errorCode,
  ipAddress,
  NAME_FORMS,
  orderNumber,
  person,
  personName,
  productCode,
  ticketNumber,
  username,
} from "../../values.js";
import { PRODUCTS, STORES } from "../../vocabulary.js";
import { companyMark, field, givenMark, recentDay, timeMark } from "./shared.js";

const LAYOUTS = ["details-first", "newest-first", "details-last"] as const;

/** Builds one support ticket. */
export function ticket(random: Random): DocumentModel {
  const layout = random.pick(LAYOUTS);
  const fieldStyle = random.pick(FIELD_STYLES);
  const store = random.pick(STORES);
  const who = person(random);
  const agent = person(random);
  const login = username(random, who);
  const address = ipAddress(random);
  const order = orderNumber(random);
  const build = buildNumber(random);
  const error = errorCode(random);
  // The customer signed in on the day the ticket was opened or up to three days before.
  const opened = recentDay(random);
  const signedInOn = daysBefore(opened, random.between(0, 3));
  const bought = random.sample(PRODUCTS, random.between(1, 2)).map((product) => ({
    product,
    code: productCode(random),
  }));

  // Every appearance of a value is its own mark, so each gets its own id and span.
  const user = (mention: "labeled" | "bare") =>
    entity("USERNAME", login, "customer.username", mention);
  const ip = (mention: "labeled" | "bare") => entity("IP_ADDRESS", address, "customer.ip", mention);
  const orderMark = () => decoy("order-number", order);
  const buildMark = () => decoy("build-number", build);
  const errorMark = () => decoy("error-code", error);
  const items: (string | Mark)[] = bought.flatMap(({ product, code }, at) => [
    at > 0 ? " and the " : "the ",
    `${product} (`,
    decoy("product-code", code),
    ")",
  ]);

  const header = fields(
    field(random, "ticket", decoy("ticket-number", ticketNumber(random))),
    field(random, "status", random.pick(["Open", "Pending", "Solved", "Waiting on customer"])),
    field(
      random,
      "customer",
      entity("PERSON", personName(who, random.pick(NAME_FORMS)), "customer.name", "labeled"),
    ),
    field(random, "email", entity("EMAIL", email(random, who), "customer.email", "labeled")),
    // An `@` before a username is outside its span.
    random.chance(0.3)
      ? field(random, "username", "@", user("labeled"))
      : field(random, "username", user("labeled")),
    field(random, "opened", timeMark(random, opened)),
  );
  const title = lines([
    companyMark(store),
    random.pick([" Support", " Help Center", " Customer Care"]),
  ]);

  // The customer's message, and in about a third a card or account number pasted into it.
  const pasted: Inline[] = random.chance(1 / 3)
    ? [
        random.chance(0.5)
          ? [
              "In case it helps, the card I paid with is ",
              entity("CREDIT_CARD", creditCard(random), "payment.card", "bare"),
              ".",
            ]
          : [
              "My account number is ",
              entity("ACCOUNT_NUMBER", accountNumber(random), "customer.account", "bare"),
              " if you need it.",
            ],
      ]
    : [];
  const signOff = random.pick<Inline[]>([
    [["Thanks, ", givenMark(who)]],
    [["Thanks,"], [entity("PERSON", personName(who, "first-last"), "customer.name", "bare")]],
    [["- ", givenMark(who)]],
  ]);
  const message = lines(
    random.pick(["Customer wrote:", "Message from customer:", "Original message:"]),
    random.pick<Inline>([
      ["Hi, I ordered ", ...items, " on order ", orderMark(), " and it still has not arrived."],
      ["Hello. Order ", orderMark(), " came today without ", ...items, "."],
      ["Hi there, I want to return ", ...items, " from order ", orderMark(), "."],
    ]),
    random.pick<Inline>([
      [
        "When I try to check it in the app I get error ",
        errorMark(),
        ". I am on version ",
        buildMark(),
        ".",
      ],
      [
        "The app shows ",
        errorMark(),
        " every time I open my orders (app version ",
        buildMark(),
        ").",
      ],
      ["Your app keeps saying ", errorMark(), ". Settings says the build is ", buildMark(), "."],
    ]),
    ...pasted,
    ...signOff,
  );

  // The sign-in log line: the time, then the address, and sometimes the username and build.
  const signedIn = timeMark(random, signedInOn);
  const log = lines(
    random.pick(["Sign-in log:", "Recent activity:", "Last sign-in:"]),
    random.pick<Inline>([
      [
        signedIn,
        "  sign-in  user=",
        user("labeled"),
        "  ip=",
        ip("labeled"),
        "  app=",
        buildMark(),
      ],
      [signedIn, " sign-in succeeded for ", user("bare"), " from ", ip("bare")],
      [signedIn, " ", ip("bare"), " login ok"],
    ]),
  );

  const shipping = decoy("amount", amount(random.between(4, 12) * 100 + 99));
  const refund = decoy("amount", amount(random.between(12, 180) * 100 + random.pick([0, 50, 99])));
  const reply = lines(
    random.pick(["Agent reply:", "Reply from support:", "Our reply:"]),
    random.pick<Inline>([
      ["Hi ", givenMark(who), ","],
      ["Hello ", givenMark(who), ","],
      ["Thanks for writing in, ", givenMark(who), "."],
    ]),
    random.pick<Inline>([
      [
        "I am sorry about the trouble with this order. I have sent a replacement at no charge and refunded ",
        shipping,
        " for shipping.",
      ],
      [
        "Error ",
        errorMark(),
        " means the app could not reach your order history. Please update the app and sign in again.",
      ],
      [
        "I can see your last sign-in, so the account itself is fine. A refund of ",
        refund,
        " is on its way.",
      ],
    ]),
    [neutral("agent-name", personName(agent, "first-last"))],
    [companyMark(store), " Support"],
  );
  const answer = lines(
    random.pick(["Customer replied:", "Reply from customer:", "Customer wrote back:"]),
    random.pick([
      "That worked, thank you!",
      "Got it. Thanks for the quick help.",
      "Thanks, I will try that tonight.",
    ]),
    ...(random.chance(0.5) ? [[givenMark(who)]] : []),
  );

  const thread: Block[] =
    layout === "newest-first" ? [answer, reply, message, log] : [message, log, reply, answer];
  const blocks =
    layout === "details-last" ? [title, ...thread, header] : [title, header, ...thread];
  return { blocks, fieldStyle, layout };
}
