import type { FormEvent } from 'react';
import type { Window } from '../../../backend/src/types/api';

interface Props { keyword: string; setKeyword: (value: string) => void; window: Window; setWindow: (value: Window) => void; loading: boolean; onSearch: () => void }
export default function SearchForm({ keyword, setKeyword, window, setWindow, loading, onSearch }: Props) {
  function submit(event: FormEvent) { event.preventDefault(); onSearch(); }
  return <form className="searchbar" onSubmit={submit}>
    <span className="search-glyph" aria-hidden="true">⌕</span>
    <input aria-label="Search a keyword" value={keyword} onChange={(event) => setKeyword(event.target.value)} placeholder="Search any topic…" maxLength={100} />
    <div className="window-picker" aria-label="Time window">
      {(['24h', '1w', '1m'] as Window[]).map((option) => <button type="button" key={option} className={window === option ? 'selected' : ''} onClick={() => setWindow(option)}>{option === '24h' ? '24h' : option === '1w' ? '7 days' : '30 days'}</button>)}
    </div>
    <button className="search-submit" disabled={loading || !keyword.trim()} type="submit">{loading ? <span className="spinner" /> : 'Explore'}<span aria-hidden="true"> ↗</span></button>
  </form>;
}
