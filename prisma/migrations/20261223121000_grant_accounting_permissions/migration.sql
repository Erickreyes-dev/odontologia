-- La migración 20260720123000 creó los permisos de contabilidad pero no los asignó a ningún rol, así que las
-- clínicas que ya existían no veían el módulo. Se asignan a los roles que pueden editar roles (ya podían
-- dárselos a sí mismos) y que no tienen ninguno, para respetar los que ya se configuraron a mano.
INSERT INTO `RolPermiso` (`id`, `rolId`, `permisoId`, `createAt`)
SELECT UUID(), admin.`rolId`, contable.`id`, NOW(3)
FROM (
  SELECT rp.`rolId`
  FROM `RolPermiso` rp
  JOIN `Permiso` p ON p.`id` = rp.`permisoId` AND p.`nombre` = 'editar_roles'
  WHERE NOT EXISTS (
    SELECT 1
    FROM `RolPermiso` rp2
    JOIN `Permiso` p2 ON p2.`id` = rp2.`permisoId`
    WHERE rp2.`rolId` = rp.`rolId`
      AND p2.`nombre` IN (
        'ver_contabilidad', 'ver_dashboard_financiero', 'ver_ingresos', 'crear_ingresos', 'editar_ingresos',
        'ver_honorarios', 'editar_honorarios', 'liquidar_honorarios', 'ver_egresos', 'crear_egresos', 'editar_egresos',
        'ver_estado_resultados', 'ver_catalogos_contables', 'editar_catalogos_contables',
        'ver_equipos_instrumentos', 'editar_equipos_instrumentos'
      )
  )
) admin
JOIN `Permiso` contable ON contable.`nombre` IN (
  'ver_contabilidad', 'ver_dashboard_financiero', 'ver_ingresos', 'crear_ingresos', 'editar_ingresos',
  'ver_honorarios', 'editar_honorarios', 'liquidar_honorarios', 'ver_egresos', 'crear_egresos', 'editar_egresos',
  'ver_estado_resultados', 'ver_catalogos_contables', 'editar_catalogos_contables',
  'ver_equipos_instrumentos', 'editar_equipos_instrumentos'
);
