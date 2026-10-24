// The lists on the website's pages whose items can be added and removed in
// the admin. Each item has the listed `fields`, in both languages; with a
// `photoSection` every item also gets its own photo slot in that section of
// the page's images (page.definitions.ts, an open section). Without a saved
// list the site shows the items it ships with.

export interface ListFieldDefinition {
  field: string;
  multiline?: boolean;
}

export interface ListDefinition {
  fields: ListFieldDefinition[];
  max: number;
  photoSection?: string;
}

export const LIST_DEFINITIONS: Record<string, Record<string, ListDefinition>> =
  {
    about: {
      team: {
        fields: [{ field: 'name' }, { field: 'role' }],
        max: 30,
        photoSection: 'team',
      },
      faq: {
        fields: [{ field: 'question' }, { field: 'answer', multiline: true }],
        max: 30,
      },
    },
  };

export function getListDefinitions(
  page: string,
): Record<string, ListDefinition> | undefined {
  return LIST_DEFINITIONS[page];
}
