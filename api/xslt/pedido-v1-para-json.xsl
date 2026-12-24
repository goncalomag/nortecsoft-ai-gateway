<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0"
    xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:xs="http://www.w3.org/2001/XMLSchema"
    xmlns:p="urn:nortecsoft:pei:pedido:v1"
    xmlns:map="http://www.w3.org/2005/xpath-functions/map"
    exclude-result-prefixes="#all">

  <xsl:output method="json" indent="yes"/>

  <xsl:template match="/p:pedidoAssistencia">
    <xsl:variable name="detalhe" select="p:detalhesTarefa/*[1]"/>
    <xsl:sequence select="map {
      'versao': string(@versao),
      'pedidoId': string(p:pedidoId),
      'dataHora': string(p:dataHora),
      'utilizadorId': string(p:utilizadorId),
      'equipaId': string(p:equipaId),
      'projetoId': string(p:projetoId),
      'tipoTarefa': string(p:tipoTarefa),
      'detalhesTarefa': map {
        'tipo': local-name($detalhe),
        'dados': map:merge(
          for $el in $detalhe/*
          return map:entry(
            local-name($el),
            if ($el/p:item)
            then array { $el/p:item ! string(.) }
            else string($el)
          )
        )
      },
      'contexto': map {
        'linguagem': string(p:contexto/p:linguagem),
        'ficheirosOrigem': array { p:contexto/p:ficheirosOrigem/p:item ! string(.) },
        'excertosCodigo': array { p:contexto/p:excertosCodigo/p:item ! string(.) }
      },
      'restricoes': map {
        'modeloPretendido': string(p:restricoes/p:modeloPretendido),
        'maxTokensResposta': xs:integer(p:restricoes/p:maxTokensResposta),
        'classificacaoDados': string(p:restricoes/p:classificacaoDados)
      },
      'templateVersao': xs:integer(p:templateVersao)
    }"/>
  </xsl:template>

</xsl:stylesheet>
