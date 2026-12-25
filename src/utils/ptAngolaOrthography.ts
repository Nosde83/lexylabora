/**
 * Authentic Angolan Portuguese Orthographic Converter (Norma Pré-Acordo Ortográfico de 1990 / Pré-AO90).
 *
 * Angola did not ratify the 1990 Orthographic Agreement (AO90). Official legislation
 * (Diário da República, Legislação Laboral Vigente), courts, and corporate
 * documentation retain classical silent consonants (c, p before c/ç/t) and traditional hyphenation.
 *
 * Preserves exact capitalization (UPPERCASE, Capitalized, lowercase) and avoids mutating
 * URLs, email addresses, or object property keys.
 */

function preserveCase(source: string, replacement: string): string {
  if (!source) return replacement;
  if (source === source.toUpperCase() && source !== source.toLowerCase()) {
    return replacement.toUpperCase();
  }
  const first = source.charAt(0);
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

// Carefully curated AO90 -> Pre-AO90 Angolan Portuguese word/stem mappings
const PRE_AO90_RULES: Array<[RegExp, string]> = [
  // acção / acções / accionar
  [/\bação\b/gi, 'acção'],
  [/\bações\b/gi, 'acções'],
  [/\bacionar\b/gi, 'accionar'],
  [/\bacionado\b/gi, 'accionado'],
  [/\bacionada\b/gi, 'accionada'],
  [/\bacionamento\b/gi, 'accionamento'],

  // actual / actualizar / activar / activo / actividade / actuar / acto
  [/\batual\b/gi, 'actual'],
  [/\batuais\b/gi, 'actuais'],
  [/\batualmente\b/gi, 'actualmente'],
  [/\batualizar\b/gi, 'actualizar'],
  [/\batualiza\b/gi, 'actualiza'],
  [/\batualize\b/gi, 'actualize'],
  [/\batualizado\b/gi, 'actualizado'],
  [/\batualizada\b/gi, 'actualizada'],
  [/\batualizados\b/gi, 'actualizados'],
  [/\batualizadas\b/gi, 'actualizadas'],
  [/\batualização\b/gi, 'actualização'],
  [/\batualizações\b/gi, 'actualizações'],
  [/\bativo\b/gi, 'activo'],
  [/\bativa\b/gi, 'activa'],
  [/\bativos\b/gi, 'activos'],
  [/\bativas\b/gi, 'activas'],
  [/\bativar\b/gi, 'activar'],
  [/\bative\b/gi, 'active'],
  [/\bativado\b/gi, 'activado'],
  [/\bativada\b/gi, 'activada'],
  [/\bativação\b/gi, 'activação'],
  [/\batividade\b/gi, 'actividade'],
  [/\batividades\b/gi, 'actividades'],
  [/\binativo\b/gi, 'inactivo'],
  [/\binativa\b/gi, 'inactiva'],
  [/\binativos\b/gi, 'inactivos'],
  [/\binativas\b/gi, 'inactivas'],
  [/\bdesativar\b/gi, 'desactivar'],
  [/\bdesativado\b/gi, 'desactivado'],
  [/\bdesativada\b/gi, 'desactivada'],
  [/\breativar\b/gi, 'reactivar'],
  [/\breativado\b/gi, 'reactivado'],
  [/\batuar\b/gi, 'actuar'],
  [/\batua\b/gi, 'actua'],
  [/\batuação\b/gi, 'actuação'],
  [/\batuando\b/gi, 'actuando'],
  [/\bato\b/gi, 'acto'],
  [/\batos\b/gi, 'actos'],

  // adoptar / afectar / aspecto
  [/\badotar\b/gi, 'adoptar'],
  [/\badota\b/gi, 'adopta'],
  [/\badotou\b/gi, 'adoptou'],
  [/\badotado\b/gi, 'adoptado'],
  [/\badotada\b/gi, 'adoptada'],
  [/\badotados\b/gi, 'adoptados'],
  [/\badotadas\b/gi, 'adoptadas'],
  [/\badoção\b/gi, 'adopção'],
  [/\bafetar\b/gi, 'afectar'],
  [/\bafeta\b/gi, 'afecta'],
  [/\bafetado\b/gi, 'afectado'],
  [/\bafetada\b/gi, 'afectada'],
  [/\bafetados\b/gi, 'afectados'],
  [/\bafetadas\b/gi, 'afectadas'],
  [/\bafeto\b/gi, 'afecto'],
  [/\baspeto\b/gi, 'aspecto'],
  [/\baspetos\b/gi, 'aspectos'],

  // carácter / colectivo
  [/\bcaráter\b/gi, 'carácter'],
  [/\bcoletivo\b/gi, 'colectivo'],
  [/\bcoletiva\b/gi, 'colectiva'],
  [/\bcoletivos\b/gi, 'colectivos'],
  [/\bcoletivas\b/gi, 'colectivas'],
  [/\bcoletividade\b/gi, 'colectividade'],

  // correcto / correcção / incorrecto
  [/\bcorreto\b/gi, 'correcto'],
  [/\bcorreta\b/gi, 'correcta'],
  [/\bcorretos\b/gi, 'correctos'],
  [/\bcorretas\b/gi, 'correctas'],
  [/\bcorretamente\b/gi, 'correctamente'],
  [/\bcorreção\b/gi, 'correcção'],
  [/\bcorreções\b/gi, 'correcções'],
  [/\bcorretivo\b/gi, 'correctivo'],
  [/\bcorretiva\b/gi, 'correctiva'],
  [/\bcorretivos\b/gi, 'correctivos'],
  [/\bcorretivas\b/gi, 'correctivas'],
  [/\bincorreto\b/gi, 'incorrecto'],
  [/\bincorreta\b/gi, 'incorrecta'],
  [/\bincorretos\b/gi, 'incorrectos'],
  [/\bincorretas\b/gi, 'incorrectas'],

  // detectar / detecção
  [/\bdetetar\b/gi, 'detectar'],
  [/\bdeteta\b/gi, 'detecta'],
  [/\bdetetou\b/gi, 'detectou'],
  [/\bdetetado\b/gi, 'detectado'],
  [/\bdetetada\b/gi, 'detectada'],
  [/\bdetetados\b/gi, 'detectados'],
  [/\bdetetadas\b/gi, 'detectadas'],
  [/\bdetetámos\b/gi, 'detectámos'],
  [/\bdeteção\b/gi, 'detecção'],

  // directo / direcção / director / indirecto
  [/\bdireto\b/gi, 'directo'],
  [/\bdireta\b/gi, 'directa'],
  [/\bdiretos\b/gi, 'directos'],
  [/\bdiretas\b/gi, 'directas'],
  [/\bdiretamente\b/gi, 'directamente'],
  [/\bdireção\b/gi, 'direcção'],
  [/\bdireções\b/gi, 'direcções'],
  [/\bdiretor\b/gi, 'director'],
  [/\bdiretora\b/gi, 'directora'],
  [/\bdiretores\b/gi, 'directores'],
  [/\bdiretoria\b/gi, 'directoria'],
  [/\bdiretriz\b/gi, 'directriz'],
  [/\bdiretrizes\b/gi, 'directrizes'],
  [/\bindireto\b/gi, 'indirecto'],
  [/\bindireta\b/gi, 'indirecta'],
  [/\bindiretamente\b/gi, 'indirectamente'],

  // efectivo / efectuar / electrónico / eléctrico / exacto / excepção / extracto
  [/\befetivo\b/gi, 'efectivo'],
  [/\befetiva\b/gi, 'efectiva'],
  [/\befetivos\b/gi, 'efectivos'],
  [/\befetivas\b/gi, 'efectivas'],
  [/\befetivamente\b/gi, 'efectivamente'],
  [/\befetuar\b/gi, 'efectuar'],
  [/\befetuado\b/gi, 'efectuado'],
  [/\befetuada\b/gi, 'efectuada'],
  [/\befetuados\b/gi, 'efectuados'],
  [/\befetuadas\b/gi, 'efectuadas'],
  [/\befetuando\b/gi, 'efectuando'],
  [/\beletrónico\b/gi, 'electrónico'],
  [/\beletrónica\b/gi, 'electrónica'],
  [/\beletrónicos\b/gi, 'electrónicos'],
  [/\beletrónicas\b/gi, 'electrónicas'],
  [/\beletronicamente\b/gi, 'electronicamente'],
  [/\belétrico\b/gi, 'eléctrico'],
  [/\belétrica\b/gi, 'eléctrica'],
  [/\bexato\b/gi, 'exacto'],
  [/\bexata\b/gi, 'exacta'],
  [/\bexatos\b/gi, 'exactos'],
  [/\bexatas\b/gi, 'exactas'],
  [/\bexatamente\b/gi, 'exactamente'],
  [/\bexatidão\b/gi, 'exactidão'],
  [/\bexceção\b/gi, 'excepção'],
  [/\bexceções\b/gi, 'excepções'],
  [/\bexcecional\b/gi, 'excepcional'],
  [/\bexcecionais\b/gi, 'excepcionais'],
  [/\bexcecionalmente\b/gi, 'excepcionalmente'],
  [/\bextrato\b/gi, 'extracto'],
  [/\bextratos\b/gi, 'extractos'],

  // factura / infracção / inspecção / interactivo
  [/\bfatura\b/gi, 'factura'],
  [/\bfaturas\b/gi, 'facturas'],
  [/\bfaturação\b/gi, 'facturação'],
  [/\binfração\b/gi, 'infracção'],
  [/\binfrações\b/gi, 'infracções'],
  [/\binfrator\b/gi, 'infractor'],
  [/\binfratora\b/gi, 'infractora'],
  [/\binspeção\b/gi, 'inspecção'],
  [/\binspeções\b/gi, 'inspecções'],
  [/\binspetor\b/gi, 'inspector'],
  [/\binspetora\b/gi, 'inspectora'],
  [/\binterativo\b/gi, 'interactivo'],
  [/\binterativa\b/gi, 'interactiva'],
  [/\binteração\b/gi, 'interacção'],

  // objecto / objectivo / óptimo / optimizar / percepção / perspectiva / projecto / protecção
  [/\bobjeto\b/gi, 'objecto'],
  [/\bobjetos\b/gi, 'objectos'],
  [/\bobjetivo\b/gi, 'objectivo'],
  [/\bobjetiva\b/gi, 'objectiva'],
  [/\bobjetivos\b/gi, 'objectivos'],
  [/\bobjetivas\b/gi, 'objectivas'],
  [/\bobjetivamente\b/gi, 'objectivamente'],
  [/\bobjeção\b/gi, 'objecção'],
  [/\bobjeções\b/gi, 'objecções'],
  [/\bsubjetivo\b/gi, 'subjectivo'],
  [/\bsubjetiva\b/gi, 'subjectiva'],
  [/\bótimo\b/gi, 'óptimo'],
  [/\bótima\b/gi, 'óptima'],
  [/\botimizar\b/gi, 'optimizar'],
  [/\botimização\b/gi, 'optimização'],
  [/\bperceção\b/gi, 'percepção'],
  [/\bperspetiva\b/gi, 'perspectiva'],
  [/\bperspetivas\b/gi, 'perspectivas'],
  [/\bprojeto\b/gi, 'projecto'],
  [/\bprojetos\b/gi, 'projectos'],
  [/\bprojetar\b/gi, 'projectar'],
  [/\bproteção\b/gi, 'protecção'],
  [/\bprotetor\b/gi, 'protector'],
  [/\bprotetora\b/gi, 'protectora'],

  // reacção / recepção / rectificar / redacção / respectivo / sector / selecção / transacção
  [/\breação\b/gi, 'reacção'],
  [/\breações\b/gi, 'reacções'],
  [/\breceção\b/gi, 'recepção'],
  [/\brececionista\b/gi, 'recepcionista'],
  [/\bretificar\b/gi, 'rectificar'],
  [/\bretificação\b/gi, 'rectificação'],
  [/\bretificado\b/gi, 'rectificado'],
  [/\bredação\b/gi, 'redacção'],
  [/\bredator\b/gi, 'redactor'],
  [/\brespetivo\b/gi, 'respectivo'],
  [/\brespetiva\b/gi, 'respectiva'],
  [/\brespetivos\b/gi, 'respectivos'],
  [/\brespetivas\b/gi, 'respectivas'],
  [/\brespetivamente\b/gi, 'respectivamente'],
  [/\bsetor\b/gi, 'sector'],
  [/\bsetores\b/gi, 'sectores'],
  [/\bsetorial\b/gi, 'sectorial'],
  [/\bseleção\b/gi, 'selecção'],
  [/\bselecionar\b/gi, 'seleccionar'],
  [/\bseleciona\b/gi, 'selecciona'],
  [/\bselecione\b/gi, 'seleccione'],
  [/\bselecionado\b/gi, 'seleccionado'],
  [/\bselecionada\b/gi, 'seleccionada'],
  [/\bselecionados\b/gi, 'seleccionados'],
  [/\bselecionadas\b/gi, 'seleccionadas'],
  [/\btransação\b/gi, 'transacção'],
  [/\btransações\b/gi, 'transacções'],

  // Traditional Pre-AO90 hyphenation & additional legal stems
  [/\bsuscetível\b/gi, 'susceptível'],
  [/\bsuscetíveis\b/gi, 'susceptíveis'],
  [/\bfator\b/gi, 'factor'],
  [/\bfatores\b/gi, 'factores'],
  [/\brefletir\b/gi, 'reflectir'],
  [/\breflete\b/gi, 'reflecte'],
  [/\brefletindo\b/gi, 'reflectindo'],
  [/\brefletido\b/gi, 'reflectido'],
  [/\brefletida\b/gi, 'reflectida'],
  [/\bcaraterística\b/gi, 'característica'],
  [/\bcaraterísticas\b/gi, 'características'],
  [/\bcontato\b/gi, 'contacto'],
  [/\bcontatos\b/gi, 'contactos'],
  [/\binfraestrutura\b/gi, 'infra-estrutura'],
  [/\binfraestruturas\b/gi, 'infra-estruturas'],
  [/\bautoavaliação\b/gi, 'auto-avaliação'],
  [/\bextrajudicial\b/gi, 'extra-judicial'],
  [/\bcorresponsável\b/gi, 'co-responsável'],
  [/\bcontrarrazões\b/gi, 'contra-razões'],
];

/**
 * Converts a Portuguese (AO90) string into Angolan Portuguese (Pré-AO90).
 * Leaves URLs and email addresses intact.
 */
export function toAngolaPreAO90(input: string): string {
  if (!input || typeof input !== 'string') return input;

  // Split around URLs and email addresses so technical tokens are never altered
  const segments = input.split(/(https?:\/\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g);
  return segments
    .map((seg, idx) => {
      // Odd indices are captured URLs/emails — preserve verbatim
      if (idx % 2 === 1) return seg;
      let out = seg;
      for (const [pattern, replacement] of PRE_AO90_RULES) {
        out = out.replace(pattern, (match) => preserveCase(match, replacement));
      }
      return out;
    })
    .join('');
}

/**
 * Recursively converts all string values in an object or array to Angolan Portuguese (Pré-AO90),
 * preserving all object keys verbatim so lookup keys (e.g. Firestore enum values) remain intact.
 */
export function deepConvertToAngolaPreAO90<T>(value: T): T {
  if (typeof value === 'string') {
    return toAngolaPreAO90(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepConvertToAngolaPreAO90(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepConvertToAngolaPreAO90(v);
    }
    return out as T;
  }
  return value;
}

/**
 * Capitalizes month names in formal Portuguese dates as used in Pre-AO90 official Angolan documents
 * (e.g., "15 de dezembro de 2026" -> "15 de Dezembro de 2026").
 */
export function capitalizePortugueseMonths(dateStr: string): string {
  return dateStr.replace(
    /\b(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/g,
    (m) => m.charAt(0).toUpperCase() + m.slice(1)
  );
}
