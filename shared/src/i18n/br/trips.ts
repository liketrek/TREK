import type { TranslationStrings } from '../types';

const trips: TranslationStrings = {
  'trips.reminder': 'Lembrete',
  'trips.reminderNone': 'Nenhum',
  'trips.reminderDays': '{count} dias',
  'trips.reminderDays.one': '{count} dia',
  'trips.reminderCustom': 'Personalizado',
  'trips.memberRemoved': '{username} removido',
  'trips.memberRemoveError': 'Falha ao remover',
  'trips.memberAdded': '{username} adicionado',
  'trips.memberAddError': 'Falha ao adicionar',
  'trips.reminderDaysBefore': 'dias antes da partida',
  'trips.reminderDaysBefore.one': 'dia antes da partida',
  'trips.reminderDisabledHint':
    'Os lembretes de viagem estão desativados. Ative-os em Admin > Notificações > Lembretes de viagem.',
  'trips.routeExcludedByDefault': 'Deixar os lugares fora da rota por padrão',
  'trips.routeExcludedByDefaultHint':
    'Daqui em diante, um lugar adicionado a um dia começa fora da rota; use Colocar de volta na rota nos lugares por onde o trajeto passa. Os lugares já planejados mantêm sua configuração.',
};
export default trips;
