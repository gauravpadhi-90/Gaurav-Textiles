import { t } from '../i18n.js';
import { canInstall, installed, install, isIphone } from './install.js';

export function InstallCard() {
  return (
    <div class="card pad">
      <h2 class="section-title">{t('install.title')}</h2>
      {installed.value ? (
        <p>{t('install.done')}</p>
      ) : (
        <>
          <p class="note">{t('install.why')}</p>
          {canInstall.value ? (
            <button class="btn primary" onClick={install}>
              {t('install.go')}
            </button>
          ) : (
            <p>{isIphone() ? t('install.iphone') : t('install.other')}</p>
          )}
        </>
      )}
    </div>
  );
}
