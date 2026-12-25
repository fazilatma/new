<?php
/* One-time encrypted data restore helper. Removed immediately after success. */
@set_time_limit(300);
header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
$token=(string)($_GET['t']??'');
$encPath=__DIR__.'/operator_settings.enc';
if(strlen($token)<24||!is_file($encPath)){http_response_code(400);echo json_encode(['ok'=>false,'error'=>'restore_unavailable']);exit;}
$raw=@file_get_contents($encPath);
if(!is_string($raw)||strlen($raw)<29){http_response_code(400);echo json_encode(['ok'=>false,'error'=>'payload_invalid']);exit;}
$iv=substr($raw,0,12);$tag=substr($raw,12,16);$ct=substr($raw,28);
$gz=openssl_decrypt($ct,'aes-256-gcm',hash('sha256',$token,true),OPENSSL_RAW_DATA,$iv,$tag,'S4R1');
$json=is_string($gz)?@gzdecode($gz):false;
$bundle=is_string($json)?json_decode($json,true):null;
if(!is_array($bundle)||!is_array($bundle['files']??null)){http_response_code(403);echo json_encode(['ok'=>false,'error'=>'restore_auth_failed']);exit;}
$done=[];$errors=[];
foreach($bundle['files'] as $name=>$meta){
  $name=basename((string)$name);
  if($name===''||$name!==($metaName=(string)($meta['_name']??$name))||str_starts_with($name,'.'))continue;
  $b64=(string)($meta['b64']??'');$data=base64_decode($b64,true);
  if($data===false){$errors[]=$name.':base64';continue;}
  $dst=__DIR__.'/'.$name;$tmp=$dst.'.restore-'.bin2hex(random_bytes(5));
  if(@file_put_contents($tmp,$data,LOCK_EX)!==strlen($data)){@unlink($tmp);$errors[]=$name.':write';continue;}
  if(!@rename($tmp,$dst)){@unlink($tmp);$errors[]=$name.':rename';continue;}
  if(in_array($name,['connections.json','ai_providers.json','ai_key_state.json'],true))@chmod($dst,0600);
  $done[]=$name;
}
$ok=in_array('profiles.json',$done,true)&&!$errors;
if($ok){@unlink($encPath);@unlink(__FILE__);}
$out=['ok'=>$ok,'restored'=>$done,'errors'=>$errors,'profile_count'=>0,'source'=>'encrypted_verified_settings_bundle'];
if(is_file(__DIR__.'/profiles.json')){$p=json_decode((string)@file_get_contents(__DIR__.'/profiles.json'),true);$out['profile_count']=is_array($p)?count($p):0;}
if(!$ok)http_response_code(500);echo json_encode($out,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);
