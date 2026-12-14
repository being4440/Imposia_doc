import React from 'react';

export type AppView = 'wizard' | 'workspace' | 'preview' | 'results' | 'tutorials' | 'cost';

interface TopBarProps {
  activeView: AppView;
  hasResults: boolean;
  onNavigate: (view: AppView) => void;
  onNavigateAbout: () => void;
  onStartImposing: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  hasResults,
  onNavigate,
  onNavigateAbout,
  onStartImposing,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#D7E6F3] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-3.5 sm:py-4">
        <button
          type="button"
          onClick={() => onNavigate('wizard')}
          className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0F2438] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0284C7]"
        >
          Imposia Doc
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#47647E]"
        >
          <button
            type="button"
            onClick={() => onNavigate('wizard')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
              activeView === 'wizard' ? 'text-[#0284C7] underline' : ''
            }`}
          >
            Print Studio
          </button>
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
              activeView === 'workspace' ? 'text-[#0284C7] underline' : ''
            }`}
          >
            Inspect PDF
          </button>
          <button
            type="button"
            onClick={() => {
              if (hasResults) onNavigate('preview');
            }}
            disabled={!hasResults}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              hasResults
                ? `cursor-pointer hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
                    activeView === 'preview' ? 'text-[#0284C7] underline' : ''
                  }`
                : 'cursor-not-allowed text-[#9FB4C7]'
            }`}
          >
            Print Preview
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tutorials')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
              activeView === 'tutorials' ? 'text-[#0284C7] underline' : ''
            }`}
          >
            Tutorials
          </button>
          <button
            type="button"
            onClick={() => onNavigate('cost')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
              activeView === 'cost' ? 'text-[#0284C7] underline' : ''
            }`}
          >
            Calculate Cost
          </button>
          <a
            href="#about-creator"
            onClick={(e) => {
              e.preventDefault();
              onNavigateAbout();
            }}
            className="whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7]"
          >
            About
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('cost')}
            className={`md:hidden text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              activeView === 'cost'
                ? 'text-[#0284C7] underline underline-offset-4'
                : 'text-[#47647E] hover:text-[#0F2438]'
            }`}
          >
            Cost
          </button>
          <a
            href="#about-creator"
            onClick={(e) => {
              e.preventDefault();
              onNavigateAbout();
            }}
            className="md:hidden text-xs font-semibold text-[#47647E] hover:text-[#0F2438] whitespace-nowrap shrink-0"
          >
            About
          </a>
          <button
            type="button"
            onClick={onStartImposing}
            className="rounded-lg bg-[#0284C7] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
          >
            Start imposing
          </button>
        </div>
      </div>
    </header>
  );
};
