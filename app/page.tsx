import Link from "next/link";
import { getOptionalAppSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const EXAMPLE_ITEMS = [
  {
    name: "Laptop",
    qty: "15 units",
    deccan: {
      unit: "₹52,000 each",
      total: "₹9,20,400 (incl. 18% tax)",
      lowest: false,
    },
    narmada: {
      unit: "₹49,500 each",
      total: "₹8,76,150 (incl. 18% tax)",
      lowest: false,
    },
    bluepeak: {
      unit: "₹48,900 each",
      total: "₹8,65,530 (incl. 18% tax)",
      lowest: true,
    },
  },
  {
    name: "Ergonomic chair",
    qty: "15 units",
    deccan: {
      unit: "₹5,800 each",
      total: "₹1,02,660 (incl. 18% tax)",
      lowest: false,
    },
    narmada: {
      unit: "₹6,100 each",
      total: "₹1,07,970 (incl. 18% tax)",
      lowest: false,
    },
    bluepeak: {
      unit: "₹5,700 each",
      total: "₹1,00,890 (incl. 18% tax)",
      lowest: true,
    },
  },
  {
    name: "Laser printer",
    qty: "2 units",
    deccan: {
      unit: "₹18,500 each",
      total: "₹43,660 (incl. 18% tax)",
      lowest: true,
    },
    narmada: {
      unit: "₹19,200 each",
      total: "₹45,312 (incl. 18% tax)",
      lowest: false,
    },
    bluepeak: null,
  },
] as const;

export default async function HomePage() {
  let isSignedIn = false;
  try {
    const session = await getOptionalAppSession();
    isSignedIn = session !== null;
  } catch {
    isSignedIn = false;
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      <header className="px-5 py-6 md:px-10">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex h-[44px] items-center gap-3 rounded-[6px] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.svg" alt="Procura" width={36} height={36} />
            <span className="text-[20px] font-semibold tracking-tight">
              Procura
            </span>
          </Link>

          <Link
            href={isSignedIn ? "/app" : "/login"}
            className="inline-flex h-[44px] items-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[16px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {isSignedIn ? "Open Procura" : "Sign in"}
          </Link>
        </div>
      </header>

      <main className="px-5 pb-16 md:px-10">
        <div className="mx-auto max-w-[1120px]">
          <section className="pt-6 pb-12 md:pt-10">
            <h1 className="max-w-[680px] text-[32px] font-semibold leading-tight tracking-tight">
              Compare vendor quotes before you buy
            </h1>
            <p className="mt-4 max-w-[620px] text-[16px] leading-relaxed text-[var(--soft)]">
              Tell Claude what you need. Procura collects prices from your
              vendors and puts them side by side.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                href="/login?mode=signup"
                className="inline-flex h-[44px] items-center rounded-[6px] bg-[var(--brand)] px-5 text-[16px] font-medium text-white hover:opacity-95 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Create an account
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex h-[44px] items-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-5 text-[16px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                See how it works
              </a>
            </div>
          </section>

          <section aria-label="Example quote comparison" className="py-6">
            <div className="mb-3 flex items-center gap-3">
              <span className="inline-block rounded-[6px] bg-[var(--draft-tint)] px-2.5 py-0.5 text-[14px] font-medium text-[var(--ink)]">
                Example
              </span>
              <span className="text-[14px] text-[var(--muted)]">
                Pune office equipment
              </span>
            </div>

            <div className="overflow-x-auto border-b border-[var(--line)]">
              <table className="w-full min-w-[640px] border-collapse text-left text-[16px]">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 w-[200px] bg-[var(--bg)] py-1 pr-4" />
                    <th className="min-w-[180px] p-0 align-bottom font-normal" />
                    <th className="min-w-[200px] p-0 align-bottom font-normal">
                      <div className="best-cap bg-[var(--best)] px-5 py-1.5 text-center text-[14px] font-medium text-[var(--ink)]">
                        Best complete price
                      </div>
                    </th>
                    <th className="min-w-[180px] p-0 align-bottom font-normal" />
                  </tr>
                  <tr className="border-b border-[var(--line)]">
                    <th className="sticky left-0 z-10 bg-[var(--bg)] py-3 pr-4 text-[14px] font-medium text-[var(--muted)]">
                      Item
                    </th>
                    <th className="px-4 py-3 text-right align-top">
                      <div className="text-[16px] font-semibold text-[var(--ink)]">
                        Deccan Tech
                      </div>
                    </th>
                    <th className="bg-[var(--best-tint)] px-4 py-3 text-right align-top">
                      <div className="text-[16px] font-semibold text-[var(--ink)]">
                        Narmada Office
                      </div>
                    </th>
                    <th className="px-4 py-3 text-right align-top">
                      <div className="text-[16px] font-semibold text-[var(--ink)]">
                        Bluepeak Traders
                      </div>
                      <span className="mt-1 inline-block rounded-[6px] bg-[var(--wait-tint)] px-2 py-0.5 text-[14px] font-medium text-[var(--wait-text)]">
                        2 of 3 items
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {EXAMPLE_ITEMS.map((item) => (
                    <tr
                      key={item.name}
                      className="border-b border-[var(--line)] align-top"
                    >
                      <td className="sticky left-0 z-10 bg-[var(--bg)] py-3.5 pr-4">
                        <div className="font-medium text-[var(--ink)]">
                          {item.name}
                        </div>
                        <div className="mt-0.5 text-[14px] tabular-nums text-[var(--muted)]">
                          {item.qty}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-right tabular-nums">
                        <div
                          className={`font-medium ${
                            item.deccan.lowest
                              ? "text-[var(--best-text)]"
                              : "text-[var(--ink)]"
                          }`}
                        >
                          {item.deccan.unit}
                        </div>
                        {item.deccan.lowest && (
                          <div className="text-[14px] font-medium text-[var(--best-text)]">
                            Lowest
                          </div>
                        )}
                        <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                          {item.deccan.total}
                        </div>
                      </td>

                      <td className="bg-[var(--best-tint)] px-4 py-3.5 text-right tabular-nums">
                        <div className="font-medium text-[var(--ink)]">
                          {item.narmada.unit}
                        </div>
                        <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                          {item.narmada.total}
                        </div>
                      </td>

                      {item.bluepeak ? (
                        <td className="px-4 py-3.5 text-right tabular-nums">
                          <div
                            className={`font-medium ${
                              item.bluepeak.lowest
                                ? "text-[var(--best-text)]"
                                : "text-[var(--ink)]"
                            }`}
                          >
                            {item.bluepeak.unit}
                          </div>
                          {item.bluepeak.lowest && (
                            <div className="text-[14px] font-medium text-[var(--best-text)]">
                              Lowest
                            </div>
                          )}
                          <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                            {item.bluepeak.total}
                          </div>
                        </td>
                      ) : (
                        <td className="px-4 py-3.5 text-right text-[14px] text-[var(--muted)]">
                          Can&apos;t supply
                        </td>
                      )}
                    </tr>
                  ))}

                  <tr className="border-t-2 border-[var(--ink)] align-top">
                    <td className="sticky left-0 z-10 bg-[var(--bg)] py-4 pr-4 font-semibold text-[var(--ink)]">
                      Total (incl. tax)
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <div className="text-[20px] font-semibold text-[var(--ink)]">
                        ₹10,66,720
                      </div>
                      <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                        ₹9,04,000 before tax
                      </div>
                    </td>
                    <td className="bg-[var(--best-tint)] px-4 py-4 text-right tabular-nums">
                      <div className="text-[20px] font-semibold text-[var(--best-text)]">
                        ₹10,29,432
                      </div>
                      <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                        ₹8,72,400 before tax
                      </div>
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <div className="text-[20px] font-semibold text-[var(--ink)]">
                        ₹9,66,420
                      </div>
                      <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                        ₹8,19,000 before tax
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section
            id="how-it-works"
            className="mt-12 border-t border-[var(--line)] pt-10"
          >
            <h2 className="text-[18px] font-semibold">How it works</h2>
            <ol className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
              <li className="border-t border-[var(--line)] pt-4">
                <p className="text-[14px] font-medium text-[var(--muted)]">
                  1
                </p>
                <p className="mt-1 text-[16px] font-medium text-[var(--ink)]">
                  Ask Claude for what you need.
                </p>
              </li>
              <li className="border-t border-[var(--line)] pt-4">
                <p className="text-[14px] font-medium text-[var(--muted)]">
                  2
                </p>
                <p className="mt-1 text-[16px] font-medium text-[var(--ink)]">
                  Check the draft and share a link with each vendor.
                </p>
              </li>
              <li className="border-t border-[var(--line)] pt-4">
                <p className="text-[14px] font-medium text-[var(--muted)]">
                  3
                </p>
                <p className="mt-1 text-[16px] font-medium text-[var(--ink)]">
                  Compare the prices and choose.
                </p>
              </li>
            </ol>
          </section>

          <section className="mt-12 border-t border-[var(--line)] pt-10">
            <h2 className="text-[18px] font-semibold">
              Works with the Claude you already use
            </h2>
            <p className="mt-3 max-w-[620px] text-[16px] leading-relaxed text-[var(--soft)]">
              Procura has no AI of its own. Claude writes the request and
              suggests a vendor. You always publish and choose.
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-[var(--line)] px-5 py-8 md:px-10">
        <div className="mx-auto max-w-[1120px] text-[14px] text-[var(--muted)]">
          Procurement, without the complexity.
        </div>
      </footer>
    </div>
  );
}
