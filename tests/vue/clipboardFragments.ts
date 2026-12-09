// Clipboard HTML as Excel and Google Sheets put a copied range there, trimmed to what the paste reads.

export const EXCEL_FRAGMENT = `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta http-equiv=Content-Type content="text/html; charset=utf-8">
<meta name=ProgId content=Excel.Sheet>
<style>
<!--table
	{mso-displayed-decimal-separator:"\\.";
	mso-displayed-thousand-separator:"\\,";}
.xl65
	{mso-style-parent:style0;
	mso-number-format:"Short Date";}
.xl66
	{mso-number-format:"\\0022$\\0022\\#\\,\\#\\#0\\.00";}
.xl67
	{mso-number-format:Percent;}
.xl68
	{mso-number-format:"\\@";}
-->
</style>
</head>
<body link="#0563C1" vlink="#954F72">
<table border=0 cellpadding=0 cellspacing=0 width=256 style='border-collapse:collapse;width:192pt'>
<!--StartFragment-->
 <col width=64 span=4 style='width:48pt'>
 <tr height=21 style='height:16.0pt'>
  <td height=21 class=xl65 align=right width=64 style='height:16.0pt;width:48pt' x:num="45672">1/15/2025</td>
  <td class=xl66 align=right x:num="1234.5678">$1,234.57</td>
  <td class=xl67 align=right x:num="0.125">12.50%</td>
  <td class=xl68>007</td>
 </tr>
 <tr height=21 style='height:16.0pt'>
  <td x:bool="TRUE">TRUE</td>
  <td align=right x:num x:fmla="=A1+1">3</td>
  <td colspan=2>Merged &amp; wide</td>
 </tr>
 <tr>
  <td>line one<br style='mso-data-placement:same-cell'>
  line two</td>
  <td x:str="=not a formula">=not a formula</td>
  <td></td>
  <td>  spaced
   out  </td>
 </tr>
<!--EndFragment-->
</table>
</body>
</html>`;

const sheetsCell = (value: string, shown: string, extra = ""): string => `<td data-sheets-value="${value.replaceAll('"', "&quot;")}"${extra}>${shown}</td>`;

export const SHEETS_FRAGMENT = [
  `<meta charset='utf-8'><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}br {mso-data-placement:same-cell;}--></style>`,
  `<table xmlns="http://www.w3.org/1999/xhtml" cellspacing="0" cellpadding="0" dir="ltr" border="1" data-sheets-root="1">`,
  `<colgroup><col width="100"/><col width="100"/></colgroup><tbody>`,
  `<tr style="height:21px;">`,
  sheetsCell('{"1":3,"3":1234.5678}', "1,234.57", ` data-sheets-numberformat="{&quot;1&quot;:2,&quot;2&quot;:&quot;#,##0.00&quot;,&quot;3&quot;:1}"`),
  sheetsCell('{"1":2,"2":"007"}', "007"),
  `</tr><tr style="height:21px;">`,
  sheetsCell('{"1":4,"4":1}', "TRUE"),
  sheetsCell('{"1":3,"3":4}', "4", ` data-sheets-formula="=R[-1]C[-1]*2"`),
  `</tr></tbody></table></google-sheets-html-origin>`,
].join("");
