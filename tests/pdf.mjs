// Two simple test pages without external files or network access.
export function examplePdf() {
  const objects=[
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    ...[5,6].map(n=>'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents '+n+' 0 R /Resources << >> >>'),
    ...['0.1 0.4 0.2','0.9 0.4 0.1'].map(color=>{
      const command=color+' rg 20 20 260 160 re f\n'
      return '<< /Length '+command.length+' >>\nstream\n'+command+'endstream'
    })
  ]
  let content='%PDF-1.7\n',table='xref\n0 7\n0000000000 65535 f \n'
  objects.forEach((object,i)=>{
    table+=String(content.length).padStart(10,'0')+' 00000 n \n'
    content+=(i+1)+' 0 obj\n'+object+'\nendobj\n'
  })
  return Buffer.from(content+table+'trailer\n<< /Root 1 0 R /Size 7 >>\nstartxref\n'+content.length+'\n%%EOF\n')
}
