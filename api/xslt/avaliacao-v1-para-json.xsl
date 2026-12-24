<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0"
    xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
    xmlns:xs="http://www.w3.org/2001/XMLSchema"
    xmlns:a="urn:nortecsoft:pei:avaliacao:v1"
    exclude-result-prefixes="#all">

  <xsl:output method="json" indent="yes"/>

  <xsl:template match="/a:avaliacaoResposta">
    <xsl:sequence select="map {
      'versao': string(@versao),
      'pedidoId': string(a:pedidoId),
      'dataHora': string(a:dataHora),
      'resultado': string(a:resultado),
      'metricasTestes':
        if (a:metricasTestes)
        then map {
          'testesGerados': xs:integer(a:metricasTestes/a:testesGerados),
          'testesPassaram': xs:integer(a:metricasTestes/a:testesPassaram)
        }
        else (),
      'comentario':
        if (a:comentario)
        then string(a:comentario)
        else ()
    }"/>
  </xsl:template>

</xsl:stylesheet>
