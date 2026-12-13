import React from 'react';

export type AppView = 'wizard' | 'workspace' | 'preview' | 'results' | 'tutorials';

interface TopBarProps {
  activeView: AppView;
  hasResults: boolean;
  onNavigate: (view: AppView) => void;
  onStartImposing: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  hasResults,
  onNavigate,
  onStartImposing,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#D7E6F3] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-8 px-6 py-4">
        <button
          type="button"
          onClick={() => onNavigate('wizard')}
          className="font-display text-xl font-bold tracking-tight text-[#0F2438] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0284C7]"
        >
          Imposia Doc
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#47647E]">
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
            onClick={() => {
              if (hasResults) onNavigate('results');
            }}
            disabled={!hasResults}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              hasResults
                ? `cursor-pointer hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
                    activeView === 'results' ? 'text-[#0284C7] underline' : ''
                  }`
                : 'cursor-not-allowed text-[#9FB4C7]'
            }`}
          >
            Cutting Guide
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tutorials')}
            className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors hover:text-[#0F2438] hover:underline underline-offset-8 decoration-2 decoration-[#0284C7] ${
              activeView === 'tutorials' ? 'text-[#0284C7] underline' : ''
            }`}
          >
            Paper Tutorials
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={onStartImposing}
            className="rounded-lg bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
          >
            Start imposing
          </button>
        </div>
      </div>
    </header>
  );
};
