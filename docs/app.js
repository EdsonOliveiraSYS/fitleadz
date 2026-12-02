import {config} from './config.js';
import {$, element, leadFields, leadData, submitLead, registerPwa, pending, configured} from './core.js';

registerPwa();
const form = $('capture-form');
if (form) {
  leadFields($('lead-fields'));
  form.addEventListener('submit',event => {
    event.preventDefault();
    pending(form,$('capture-message'),async () => {
      if (configured() && (!config.controlador || !config.emailPrivacidade)) {
        throw new Error('A captação ficará disponível quando o canal de privacidade for configurado.');
      }
      const source = new URLSearchParams(location.search).get('origem') === 'qr' ? 'QR code' : 'Landing page';
      await submitLead(leadData(form,source));
      location.assign('./obrigado.html');
    });
  });
}
if ($('controller') && config.controlador) $('controller').textContent = config.controlador;
if ($('privacy-contact') && config.emailPrivacidade) {
  const link = element('a','Solicitar exclusão ou exercer meus direitos');
  link.href = 'mailto:' + config.emailPrivacidade + '?subject=' + encodeURIComponent('FitLeadz · Privacidade');
  $('privacy-contact').replaceChildren(link);
}
