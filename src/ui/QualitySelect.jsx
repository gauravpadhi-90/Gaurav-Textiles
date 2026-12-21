import { qualitiesFor } from '../store/index.js';
import { t } from '../i18n.js';

// A real tap-to-pick list of the qualities this party has a rate for
// (the full list for a party with no rates yet). A quality already on the
// challan stays in the list even if it is not in the party's rates, so it is never lost.
export function QualitySelect({ party, ...rest }) {
  return <PickSelect list={qualitiesFor(party)} placeholder={t('ch.pickQuality')} {...rest} />;
}

// A tap-to-pick list of names. A value not in the list (an old challan) is kept as the first choice.
export function PickSelect({ list, placeholder, value, onPick, ...rest }) {
  const v = value || '';
  const names = v && !list.some((q) => q.toLowerCase() === v.toLowerCase()) ? [v, ...list] : list;
  return (
    <select value={v} onChange={(e) => onPick(e.target.value)} {...rest}>
      <option value="">{placeholder}</option>
      {names.map((q) => (
        <option value={q}>{q}</option>
      ))}
    </select>
  );
}
