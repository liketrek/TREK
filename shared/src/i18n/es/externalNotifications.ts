import type { NotificationLocale } from '../externalNotifications/types';
import { pluralForm } from '../plural';

const es: NotificationLocale = {
  email: {
    footer: 'Recibiste esto porque tienes las notificaciones activadas en TREK.',
    manage: 'Gestionar preferencias',
    madeWith: 'Made with',
    openTrek: 'Abrir TREK',
  },
  events: {
    trip_invite: (p) => ({
      title: `Invitación a "${p.trip}"`,
      body: `${p.actor} invitó a ${p.invitee || 'un miembro'} al viaje "${p.trip}".`,
    }),
    booking_change: (p) => ({
      title: `Nueva reserva: ${p.booking}`,
      body: `${p.actor} añadió una reserva "${p.booking}" (${p.type}) a "${p.trip}".`,
    }),
    flight_departed: (p) => ({
      title: `${p.flight} ha despegado`,
      body: `${p.flight} de ${p.from} a ${p.to} está en el aire.`,
    }),
    flight_delayed: (p) => ({
      title: `${p.flight} va con retraso`,
      body: `${p.flight} de ${p.from} a ${p.to} lleva unos ${p.delay} minutos de retraso.`,
    }),
    flight_landed: (p) => ({
      title: `${p.flight} ha aterrizado`,
      body: `${p.flight} desde ${p.from} ha aterrizado en ${p.to}.`,
    }),
    trip_reminder: (p) => ({
      title: `Recordatorio: ${p.trip}`,
      body: `¡Tu viaje "${p.trip}" se acerca!`,
    }),
    todo_due: (p) => ({
      title: `Tarea pendiente: ${p.todo}`,
      body: `"${p.todo}" en "${p.trip}" vence el ${p.due}.`,
    }),
    vacay_invite: (p) => ({
      title: 'Invitación Vacay Fusion',
      body: `${p.actor} te invitó a fusionar planes de vacaciones. Abre TREK para aceptar o rechazar.`,
    }),
    vacay_share: (p) => ({
      title: 'Calendario Vacay compartido',
      body: `${p.actor} compartió su calendario de vacaciones contigo. Abre TREK para verlo.`,
    }),
    collection_invite: (p) => ({
      title: 'Invitación a colección',
      body: `${p.actor} te invitó a compartir una colección. Abre TREK para aceptar o rechazar.`,
    }),
    journey_invite: (p) => ({
      title: `Invitación a una travesía: "${p.journey}"`,
      body: `${p.actor} te ha añadido a la travesía "${p.journey}". Abre TREK para verla.`,
    }),
    journey_comment: (p) => ({
      title: `Nuevo comentario en "${p.journey}"`,
      body: `${p.actor} comentó "${p.entry}" en la travesía "${p.journey}".`,
    }),
    journey_entry_published: (p) => ({
      title: `Novedades en "${p.journey}"`,
      body: `Hay algo nuevo que leer en la travesía "${p.journey}".`,
    }),
    photos_shared: (p) => ({
      title: pluralForm(p.count, 'es', { one: `${p.count} foto compartida`, other: `${p.count} fotos compartidas` }),
      body: pluralForm(p.count, 'es', {
        one: `${p.actor} compartió ${p.count} foto en "${p.trip}".`,
        other: `${p.actor} compartió ${p.count} fotos en "${p.trip}".`,
      }),
    }),
    collab_message: (p) => ({
      title: `Nuevo mensaje en "${p.trip}"`,
      body: `${p.actor}: ${p.preview}`,
    }),
    packing_tagged: (p) => ({
      title: `Equipaje: ${p.category}`,
      body: `${p.actor} te asignó a la categoría "${p.category}" en "${p.trip}".`,
    }),
    version_available: (p) => ({
      title: 'Nueva versión de TREK disponible',
      body: `TREK ${p.version} ya está disponible. Visita el panel de administración para actualizar.`,
    }),
    replica_failure: (p) => ({
      title: 'Fallo de réplica de almacenamiento',
      body:
        `Error al escribir en la réplica '${p.backend}': ${p.op} de ${p.key} — ${p.error}.` +
        (p.suppressed !== '0'
          ? pluralForm(p.suppressed, 'es', {
              one: ` Se suprimió ${p.suppressed} error más desde la última notificación.`,
              other: ` Se suprimieron ${p.suppressed} errores más desde la última notificación.`,
            })
          : ''),
    }),
    paddle_region_requested: (p) => ({
      title: 'Región de kayak pedida',
      body: `${p.actor} está planificando una ruta en kayak en ${p.region}. Carga o rechaza sus datos de agua en la administración, en Complementos.`,
    }),
    synology_session_cleared: () => ({
      title: 'Sesión de Synology cerrada',
      body: 'Tu cuenta o URL de Synology ha cambiado. Has cerrado sesión en Synology Photos.',
    }),
    wanderer_source_hint: (p) => ({
      title: `Ruta de wanderer: ${p.tour}`,
      body:
        p.state === 'changed'
          ? `«${p.tour}» en «${p.trip}» se cambió en wanderer. Abre el recorrido y comprueba su fuente para ver todos los cambios. Nada del viaje cambia por sí solo.`
          : p.state === 'unverifiable'
            ? `«${p.tour}» en «${p.trip}» ya no se puede comprobar en wanderer. El recorrido de tu viaje se queda como está.`
            : `«${p.tour}» en «${p.trip}» puede haber cambiado en wanderer. Abre el recorrido y comprueba su fuente para saberlo. Nada del viaje cambia por sí solo.`,
    }),
    mail_booking_added: (p) => ({
      title: `Añadido desde un correo: ${p.booking}`,
      body:
        p.role === 'traveller'
          ? `${p.actor} añadió «${p.booking}» a «${p.trip}» desde un correo reenviado.`
          : `«${p.booking}» de tu correo reenviado se añadió a «${p.trip}». Puedes deshacerlo en TREK durante 7 días.`,
    }),
    mail_booking_pending: (p) => ({
      title: 'Reservas reenviadas por revisar',
      body: `Reservas reenviadas pendientes en TREK: ${p.count}. Cada una indica por qué no se añadió sola.`,
    }),
    mail_ingest_paused: () => ({
      title: 'Importación de correos en pausa',
      body: 'Por ahora TREK no acepta correos de reserva reenviados, así que espera antes de reenviarlos. Tus direcciones se mantienen y volverán a funcionar cuando vuelva la importación, y las reservas ya añadidas siguen en tus viajes.',
    }),
    plugin_notification: (p) => ({ title: p.title ?? '', body: p.body ?? '' }),
  },
  passwordReset: {
    subject: 'Restablecer tu contraseña',
    greeting: 'Hola',
    body: 'Recibimos una solicitud para restablecer la contraseña de tu cuenta de TREK. Haz clic en el botón de abajo para establecer una nueva contraseña.',
    ctaIntro: 'Restablecer contraseña',
    expiry: 'Este enlace caduca en 60 minutos.',
    ignore: 'Si no solicitaste esto, puedes ignorar este correo — tu contraseña no cambiará.',
  },
  journeySubscription: {
    confirmSubject: 'Confirma tu suscripción a "{journey}"',
    confirmBody:
      'Pediste recibir un correo cuando haya algo nuevo en la travesía "{journey}". Confirma tu dirección para empezar. Si no fuiste tú, ignora este correo y no recibirás nada más.',
    confirmCta: 'Confirmar suscripción',
    digestSubject: 'Novedades en "{journey}"',
    digestIntro: 'Hay algo nuevo que leer en "{journey}":',
    digestCta: 'Leer la travesía',
    footer: 'Recibes este correo porque sigues esta travesía.',
    unsubscribe: 'Cancelar suscripción',
  },
};

export default es;
