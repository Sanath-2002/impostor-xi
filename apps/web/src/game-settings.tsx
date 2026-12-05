import { releaseDataset, poolAvailability } from '@impostor/dataset';
import { categories, difficulties } from '@impostor/shared';
import type { Settings } from '@impostor/shared';

export const categoryNames: Record<Settings['category'], string> = {
  all: 'Classic',
  legends: 'Legends',
  barcelona: 'Barcelona',
  'premier-league': 'Premier League',
  'la-liga': 'La Liga',
  'serie-a': 'Serie A',
  bundesliga: 'Bundesliga',
  'ligue-1': 'Ligue 1',
  'world-cup': 'World Cup',
};
export const difficultyNames: Record<Settings['difficulty'], string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

const pools = poolAvailability(releaseDataset);

export function canSelect(category: Settings['category'], difficulty?: Settings['difficulty']) {
  return pools.some((pool) => pool.category === category && pool.selectable && (!difficulty || difficulty === pool.difficulty));
}

export function PoolFields({ value, onChange }: { value: Settings; onChange: (value: Settings) => void }) {
  return <div className="settings-grid">
    <label className="field-label">Category
      <select value={value.category} onChange={(event) => {
        const category = event.target.value as Settings['category'];
        const difficulty = canSelect(category, value.difficulty)
          ? value.difficulty : difficulties.find((option) => canSelect(category, option));
        if (difficulty) onChange({ ...value, category, difficulty });
      }}>
        {categories.map((category) => <option key={category} value={category} disabled={!canSelect(category)}>
          {categoryNames[category]}{canSelect(category) ? '' : ' (pool too small)'}
        </option>)}
      </select>
    </label>
    <label className="field-label">Difficulty
      <select value={value.difficulty} onChange={(event) => onChange({ ...value, difficulty: event.target.value as Settings['difficulty'] })}>
        {difficulties.map((difficulty) => <option key={difficulty} value={difficulty} disabled={!canSelect(value.category, difficulty)}>
          {difficultyNames[difficulty]}{canSelect(value.category, difficulty) ? '' : ' (pool too small)'}
        </option>)}
      </select>
    </label>
  </div>;
}

const presets = {
  clueSeconds: [15, 20, 30],
  discussionSeconds: [30, 60, 90],
  voteSeconds: [20, 30, 45],
  guessSeconds: [20, 30, 45],
} as const;
const labels = { clueSeconds: 'Time per clue', discussionSeconds: 'Discussion time', voteSeconds: 'Voting time', guessSeconds: 'Guess time' };
type TimerKey = keyof typeof presets;

export function TimerFields({ value, onChange, online = false }: { value: Settings; onChange: (value: Settings) => void; online?: boolean }) {
  const fields: TimerKey[] = online
    ? ['clueSeconds', 'discussionSeconds', 'voteSeconds', 'guessSeconds']
    : ['clueSeconds', 'discussionSeconds'];
  return <div className="settings-grid">
    {fields.map((key) => <label className="field-label" key={key}>{labels[key]}
      <select value={value[key]} onChange={(event) => {
        const seconds = presets[key].find((option) => String(option) === event.target.value);
        if (seconds) onChange({ ...value, [key]: seconds });
      }}>
        {presets[key].map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
      </select>
    </label>)}
  </div>;
}
