/** Network Information API, which Safari, Firefox and the iOS WebView do not have. */
type ConnectionNavigator = Navigator & { connection?: { saveData?: boolean; type?: string } };

/** Whether the browser says it is on mobile data or asked to save data; false where it cannot tell. */
export function isMeteredConnection(): boolean {
  const { connection } = navigator as ConnectionNavigator;
  return connection?.saveData === true || connection?.type === 'cellular';
}
