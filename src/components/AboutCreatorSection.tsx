import React from 'react';

export const AboutCreatorSection: React.FC = () => {
  return (
    <section
      id="about-creator"
      aria-labelledby="about-creator-heading"
      className="mt-14 border-t border-[#DCEAF5] pt-10"
    >
      <div className="rounded-2xl border border-[#D4E4F2] bg-white p-6 sm:p-8 lg:p-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 items-start">
          {/* Creator Identity Column */}
          <div className="md:col-span-4 flex flex-col items-start gap-4 md:border-r md:border-[#E6F0F8] md:pr-6">
            <div className="flex items-center gap-4 md:flex-col md:items-start">
              <div
                aria-hidden="true"
                className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center rounded-2xl border border-[#B8D7EC] bg-gradient-to-br from-[#0284C7] to-[#102D46] font-display text-xl sm:text-2xl font-bold tracking-tight text-white shadow-xs"
              >
                SA
              </div>

              <div>
                <span className="text-xs font-semibold tracking-wide text-[#0284C7]">
                  About the Creator
                </span>
                <h2
                  id="about-creator-heading"
                  className="mt-0.5 font-display text-2xl font-bold tracking-tight text-[#0F2438]"
                >
                  Shruti Awasthi
                </h2>
                <p className="mt-1 text-sm font-medium text-[#334E68]">
                  Creator of Imposia Doc
                </p>
                <p className="mt-0.5 text-xs text-[#5B7690]">
                  Built while crafting diaries at Silly Artifacts
                </p>
              </div>
            </div>
          </div>

          {/* Personal Story Column */}
          <div className="md:col-span-8 space-y-3.5 text-sm sm:text-base leading-relaxed text-[#334E68] max-w-[68ch]">
            <p className="font-display text-lg font-bold text-[#0F2438]">
              Hi, I&apos;m Shruti!
            </p>
            <p>
              I&apos;m an engineering student and the person behind Imposia Doc.
            </p>
            <p>
              While building my stationery brand, Silly Artifacts, I encountered a rather
              frustrating problem: arranging diary pages into print-ready sheets, getting duplex
              printing right, and figuring out how to cut and assemble everything in the correct
              order.
            </p>
            <p>
              Instead of solving the same problem repeatedly, I decided to build a tool that could
              do it automatically.
            </p>
            <p>That&apos;s how Imposia Doc started.</p>
            <p>
              I wanted to make print preparation easier for creators, stationery makers and anyone
              who just wants their PDFs to be ready for printing — without needing to understand all
              the technicalities.
            </p>
            <p>
              Built from a real problem, with a little engineering and a lot of curiosity.
            </p>
            <p className="font-display font-semibold text-[#0284C7]">
              Happy printing!
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};
