import { api } from "./api";

export interface Produto {
   id: number;
  identificacao: string;
  descricao: string;
  unidadeMedida: string;
  tipo: string;
  origem: string;
  valorVenda: number;
  valorCusto: number;
  ncm: string;
  status: string;
  localizacao: string;
}

export function getProdutosByDescription(description: string, depositoId?: number, signal?: AbortSignal): Promise<Produto[]> {
  return api.get("/stock/produtos", { params: { descricao: description, depositoId }, timeout: 60000, signal }).then((response) => {
    return response.data as Produto[];
  });
}

export interface Lote {
  id: number;
  identificacao: string;
  produtoId: number;
  identificacaoProduto: string;
  descricao: string;
  dataCriacao: string;
  quantidade: number;
  saldo: number;
  reservado?: number;
  disponivel?: number;
  dataValidade: string;
  localizacao: string;
  depositoDescricao: string;
  depositoId?: number;
  produtoNome?: string;
}

export function getLotesByProdutoId(produtoId: number, depositoId?: number): Promise<Lote[]> {
  return api.get("/stock/lotes", { params: { produtoId, depositoId }, timeout: 60000 }).then((response) => {
    return response.data as Lote[];
  });
}

export function getLotesByLocalizacao(localizacao: string, depositoId?: number): Promise<Lote[]> {
  return api.get("/stock/lotes", { params: { localizacao, depositoId }, timeout: 60000 }).then((response) => {
    return response.data as Lote[];
  });
}
export interface Deposito { id: number; identificacao?: string; descricao: string; status?: string; }
export function getDepositos(): Promise<Deposito[]> {
  return api.get("/stock/depositos", { timeout: 60000 }).then(response => response.data as Deposito[]);
}
export function getLotesByIdentificacao(identificacao: string, depositoId?: number): Promise<Lote[]> {
  return api.get("/stock/lotes", { params: { identificacao, depositoId }, timeout: 60000 }).then(response => response.data as Lote[]);
}
