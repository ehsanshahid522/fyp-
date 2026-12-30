export function MapFrame({ uri, title = 'Mechanic location' }: { uri: string; title?: string }) {
  return <iframe title={title} src={uri}
    style={{ width:'100%', height:220, border:0 }} referrerPolicy="no-referrer" />;
}
