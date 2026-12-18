/** Tipos mínimos e tolerantes das respostas da API do Notion (campos adicionais são ignorados). */
export interface NotionProperty { id?: string; type: string; [k: string]: unknown }
export interface NotionPage {
  id: string;
  url: string;
  last_edited_time: string;
  in_trash?: boolean;
  archived?: boolean;
  parent?: { type?: string; data_source_id?: string; database_id?: string; [k: string]: unknown };
  properties: Record<string, NotionProperty>;
}
export interface SchemaProperty { id: string; name: string; type: string; options?: string[] }
export interface DataSourceSchema { id: string; title: string; properties: Record<string, SchemaProperty> }
export interface RichTextItem { plain_text?: string; href?: string | null; annotations?: Record<string, boolean> }
export interface NotionBlock {
  id: string; type: string; has_children?: boolean;
  [k: string]: unknown;
  children?: NotionBlock[];
}

export interface NotionProvider {
  mode: 'real' | 'demo';
  retrieveSchema(dataSourceId: string): Promise<DataSourceSchema>;
  /** Pagina até has_more=false. Lança erro se qualquer página falhar (nunca devolve resultado parcial). */
  queryAll(dataSourceId: string): Promise<NotionPage[]>;
  retrievePage(pageId: string): Promise<NotionPage>;
  updatePage(pageId: string, properties: Record<string, unknown>): Promise<NotionPage>;
  /** Filhos diretos (paginados até o fim). */
  listBlockChildren(blockId: string): Promise<NotionBlock[]>;
}
