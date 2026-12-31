# Gateway de IA da NortecSoft

[![UC](https://img.shields.io/badge/UC-PEI%20(LEI%2FLSIRC)-1f6feb?style=flat-square)](#)
[![Ano Letivo](https://img.shields.io/badge/Ano%20Letivo-2026%2F2027-2ea043?style=flat-square)](#)
[![Runtime](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square)](#)
[![Database](https://img.shields.io/badge/MongoDB-Atlas%20%2B%20Charts-00ed64?style=flat-square)](#)
[![API Spec](https://img.shields.io/badge/Docs-OpenAPI%20%2F%20Swagger-85ea2d?style=flat-square)](#)

> Sistema de governação, auditoria e análise para utilização regulada de assistentes baseados em LLM na **NortecSoft**, desenvolvido no âmbito do Trabalho Prático de **Processamento Estruturado de Informação (PEI)** — UTP - ESTG.

---

## Sumário

- [Autores](#autores)
- [Visão Geral](#visão-geral)
- [Arquitetura do Repositório](#arquitetura-do-repositório)
- [Componentes e Responsabilidades](#componentes-e-responsabilidades)
- [Configuração e Execução](#configuração-e-execução)

---

## Autores

| Número | Nome |
| :--- | :--- |
| `8250313` | Gonçalo António Vasconcelos Ferreira |
| `8250631` | Gonçalo da Silva Magalhães |

---

## Visão Geral

O gateway centraliza pedidos e avaliações submetidos em **XML** (com validação **XSD** e conversão **XSLT** para JSON), aplica **políticas** (modelos autorizados, classificação de dados e orçamento mensal), consulta uma **cache operacional** sem depender das camadas analíticas, invoca o serviço `mock-llm` quando necessário e persiste tudo em **MongoDB** sob uma arquitetura **Medallion** com camada semântica (**PROV-O**, **DQV** e **Catálogo**).

---

## Arquitetura do Repositório

```text
.
├── api/                  # Gateway REST, rotas, pipelines, XSD/XSLT, exemplos e openapi.yaml
├── dados/                # CSVs e metadados da carga inicial
├── medallion/            # Pipelines idempotentes (Aggregation Framework)
├── mock-llm/             # Serviço HTTP que simula o LLM (POST /v1/respostas)
├── semantica/            # Artefactos de proveniência (PROV-O), qualidade (DQV) e catálogo
├── fecho-dia.js          # Orquestrador de fecho / processamento diário
├── .env.example          # Modelo de variáveis de ambiente (sem credenciais)
└── .gitignore            # Exclusões de dependências, segredos e ficheiros temporários
```

---

## Componentes e Responsabilidades

| Camada / Pasta | Função Principal | Detalhes Chave |
| :--- | :--- | :--- |
| `mock-llm/` | Simulação do modelo | Endpoint `POST /v1/respostas` (tokens, latência e erros de contexto) |
| `api/` | Gateway & API Analítica | Um ficheiro por rota/pipeline; validação XSD, conversão XSLT e Swagger em `/docs` |
| `medallion/` | Transformação de dados | Pipelines idempotentes (`$merge` / chaves determinísticas) e tratamento de erros |
| `semantica/` | Contexto dos dados | Proveniência (`PROV-O`), métricas calculadas (`DQV`) e catálogo de indicadores |
| `dados/` | Carga inicial | Datasets CSV e JSON de metadados (período base do enunciado) |
| `fecho-dia.js` | Automação | Execução/orquestração periódica de fecho e consolidação |

---

## Configuração e Execução

> [!IMPORTANT]
> A ordem exata dos scripts de carga inicial, Medallion, camada semântica e fecho diário (incluindo variáveis do `.env`) está documentada no **Anexo A do relatório**.

1. **Variáveis de ambiente:** copia `.env.example` para `.env` (e `api/.env.example` para `api/.env`, se aplicável) e preenche a URI do MongoDB.
2. **Arrancar o `mock-llm`:** `cd mock-llm && npm install && npm start` (`http://localhost:4000`).
3. **Arrancar a API REST:** `cd api && npm install && npm run dev` (`http://localhost:3000` · Swagger UI: `/docs`).
