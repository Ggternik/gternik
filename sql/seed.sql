-- Datos de ejemplo (reemplazá con datos reales del municipio / cliente)

INSERT INTO tenants (tenant_key, display_name, handoff_email, handoff_whatsapp_url, status)
VALUES ('default', 'Tenant Default', NULL, NULL, 'active')
ON CONFLICT (tenant_key) DO UPDATE SET
  display_name = EXCLUDED.display_name,
  handoff_email = EXCLUDED.handoff_email,
  handoff_whatsapp_url = EXCLUDED.handoff_whatsapp_url,
  status = EXCLUDED.status,
  updated_at = NOW();

INSERT INTO lugares_publicos (intent_slug, titulo, direccion, telefono, horario, mapa_url, resumen, acciones_json)
VALUES (
  'salud.hospital',
  'Hospital Municipal Dr. Example',
  'Av. Rivadavia 3200, CABA',
  '+54 11 4902-1234',
  'Guardia: 24 h | Consultorios: Lun–Vie 8–17 h',
  'https://www.openstreetmap.org/?mlat=-34.6118&mlon=-58.4173',
  'Entrada principal por Av. Rivadavia. Guardia en planta baja.',
  '[
    {"type": "call", "label": "Guardia", "phone": "+541149021234"},
    {"type": "link", "label": "Cómo llegar (mapa)", "url": "https://www.openstreetmap.org/"}
  ]'::jsonb
)
ON CONFLICT (intent_slug) DO UPDATE SET
  titulo = EXCLUDED.titulo,
  direccion = EXCLUDED.direccion,
  telefono = EXCLUDED.telefono,
  horario = EXCLUDED.horario,
  mapa_url = EXCLUDED.mapa_url,
  resumen = EXCLUDED.resumen,
  acciones_json = EXCLUDED.acciones_json;

INSERT INTO tramites_publicos (intent_slug, oficina, aranceles_nota, pasos, documentos, acciones)
VALUES (
  'tramites.licencia',
  'Centro de Licencias — Sede Central',
  'Valores actualizados en boletín oficial; consultá en mesa de entradas.',
  '[
    "Reservar turno en la web municipal o telefónicamente.",
    "Realizar certificado médico en centro autorizado (no mayor a 30 días).",
    "Acudir con DNI y documentación; abonar tasas en caja si corresponde."
  ]'::jsonb,
  '["DNI original y fotocopia", "Certificado médico vigente", "Licencia anterior si es renovación"]'::jsonb,
  '[
    {"type": "link", "label": "Turnos licencia", "url": "https://example.com/turnos-licencia"},
    {"type": "link", "label": "Centros médicos homologados", "url": "https://example.com/medicos"}
  ]'::jsonb
)
ON CONFLICT (intent_slug) DO UPDATE SET
  oficina = EXCLUDED.oficina,
  aranceles_nota = EXCLUDED.aranceles_nota,
  pasos = EXCLUDED.pasos,
  documentos = EXCLUDED.documentos,
  acciones = EXCLUDED.acciones;

INSERT INTO tramites_publicos (intent_slug, oficina, aranceles_nota, pasos, documentos, acciones)
VALUES (
  'tramites.turno',
  'Mesa de entradas — Municipalidad',
  NULL,
  '["Ingresá con DNI en la web de turnos.", "Elegí trámite y sede.", "Confirmá y guardá el comprobante."]'::jsonb,
  '["DNI", "En algunos trámites: comprobante de domicilio"]'::jsonb,
  '[{"type": "link", "label": "Web de turnos", "url": "https://example.com/turnos"}]'::jsonb
)
ON CONFLICT (intent_slug) DO UPDATE SET
  oficina = EXCLUDED.oficina,
  aranceles_nota = EXCLUDED.aranceles_nota,
  pasos = EXCLUDED.pasos,
  documentos = EXCLUDED.documentos,
  acciones = EXCLUDED.acciones;
