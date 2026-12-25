<?php
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_SERVER['REQUEST_URI']='/kitchen/deliveries';
foreach (['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key) $_ENV[$key]=getenv($key) ?: ($key==='JWT_SECRET'?'test-only-delivery-secret':'');
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';
use App\Kitchen\app\Services\Material\DeliveryService;
use App\Kitchen\app\Repositories\Material\DeliveryRepository;
use App\Kitchen\app\Http\Controllers\Controller;
use App\Kitchen\core\Support\GlobalRegistry;
use App\Kitchen\core\Support\ShiftSession;

$checks=0;$expect=function($value,$message)use(&$checks){++$checks;if(!$value)throw new RuntimeException($message);};
$order=['id'=>40,'supplier_name'=>'Supplier <script>alert(1)</script>','delivery_date'=>'2026-11-05','status'=>'IN_TRANSIT','can_receive'=>true,'shipment_revision'=>3,'now'=>'2026-11-04T11:00','lines'=>[
    ['key'=>str_repeat('a',64),'name'=>'Croissant <script>alert(1)</script>','sku'=>'CR','pallet_id'=>'123','ordered'=>3,'declared'=>2,'quantity'=>2,'pack_size'=>12,'unit'=>'pcs','mapped'=>true],
    ['key'=>str_repeat('b',64),'name'=>'Gift','sku'=>'CR','pallet_id'=>'456','ordered'=>0,'declared'=>1,'quantity'=>1,'pack_size'=>12,'unit'=>'pcs','mapped'=>true],
]];
$repository=new class($order) extends DeliveryRepository {
    public array $writes=[];public bool $fail=false;public bool $networkFailure=false;public bool $bare=false;
    public function __construct(public array $order){}
    public function recent(int $shop):array{
        if($this->bare)return ['success'=>true,'data'=>[['id'=>43,'supplier_name'=>null,'status'=>'PARTLY_LOST']]];
        $delivery=['id'=>40,'supplier_name'=>'Supplier <script>alert(1)</script>','delivery_date'=>'2026-11-05','status'=>'IN_TRANSIT','product_count'=>1,'pack_count'=>3];
        return ['success'=>!$this->fail,'data'=>[$delivery,array_replace($delivery,['id'=>41,'status'=>'ARCHIVED']),array_replace($delivery,['id'=>42,'status'=>'DELIVERED','product_count'=>5,'pack_count'=>1250])]];
    }
    public function detail(int $shop,int $order):array{return ['success'=>!$this->fail,'data'=>$this->order];}
    public function receive(int $shop,int $order,array $payload):array{$this->writes[]=[$shop,$order,$payload];if($this->networkFailure)return ['success'=>false,'code'=>0];return ['success'=>true,'data'=>['success_insert_delivery'=>true,'success_recalculate_costs'=>true]];}
};
GlobalRegistry::set('user',['shop_id'=>7,'device_id'=>16]);GlobalRegistry::set('lang_code','pl');
// Categories come from the existing material stock list, matched by name; the API position is kept.
$materialApi=new class extends App\Kitchen\core\Http\ApiClient {
    public bool $fail=true;public function __construct(){}
    public function get($endpoint,$decodeJson=true):array{return $this->fail?['success'=>false]:['success'=>true,'data'=>[['id_material'=>1,'material_name'=>'Gift','category_name'=>'Packaging'],['id_material'=>2,'material_name'=>'Croissant','category_name'=>'Bakery'],['id_material'=>3,'material_name'=>'Croissant <script>alert(1)</script> XL','category_name'=>'Wrong']]];}
};
$materials=new App\Kitchen\app\Repositories\Material\MaterialStocktakingRepository($materialApi);
$service=new DeliveryService($repository,$materials);
$expect($service->screen()['available'],'List available');
$expect(!$service->screen(40)['has_shift'],'Unsigned worker blocked');
$expect($service->receive(40,[])['code']===403&&$repository->writes===[],'No unsigned write');
$_COOKIE[ShiftSession::COOKIE]=ShiftSession::rules()->sign(11,'Ada',time()-60,time(),JWT_SECRET_KEY,7,date('Y-m-d'));
$expect($service->screen(40)['has_shift'],'Signed shift accepted');
$result=$service->receive(40,['shipment_revision'=>3,'delivered_on'=>'2026-11-04T10:00','quantities'=>['a'=>'2'],'id_employee'=>999,'materials'=>[['pack_price'=>999]]]);
$expect($result['success'],'Receipt result passed through');
$expect(!isset($repository->writes[0][2]['id_employee'])&&!isset($repository->writes[0][2]['materials']),'Client actor and prices never forwarded');
$repository->networkFailure=true;$expect($service->receive(40,[])['code']===502,'Transport failure is uncertain, never a validation failure');$repository->networkFailure=false;
$repository->fail=true;$expect(!$service->screen()['available'],'Read failure distinguished from empty list');$repository->fail=false;

// Categories come from the existing material stock list, matched by name; the API position is kept.
$materialApi->fail=false;
$grouped=(new DeliveryService($repository,$materials))->screen(40)['order']['line_groups'];
$expect(array_column($grouped,'name')===['Bakery','Packaging'],'Lines grouped by material category, sorted by name');
$expect($grouped[0]['lines'][0]['position']===0&&$grouped[1]['lines'][0]['position']===1,'Lines keep their API position');
$repository->order['lines'][]=['key'=>str_repeat('c',64),'name'=>'Unknown','sku'=>'X','ordered'=>1,'quantity'=>1,'mapped'=>true];
$grouped=(new DeliveryService($repository,$materials))->screen(40)['order']['line_groups'];
$expect(end($grouped)['name']===''&&end($grouped)['lines'][0]['position']===2,'Unmatched lines come last, without a category');
array_pop($repository->order['lines']);
$materialApi->fail=true;
$grouped=(new DeliveryService($repository,$materials))->screen(40)['order']['line_groups'];
$expect(count($grouped)===1&&$grouped[0]['name']===''&&count($grouped[0]['lines'])===2,'Without the material list the lines stay in one ungrouped list');
$dir=getenv('KITCHEN_DELIVERY_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-deliveries';if(!is_dir($dir))mkdir($dir,0777,true);
$container=require __DIR__.'/../src/core/Container/Container.php';
$base=['entry_employees'=>[['id'=>11,'name'=>'Ada','initials'=>'A']]];
foreach(['pl','en','fr','nl','it'] as $lang){
    GlobalRegistry::set('lang_code',$lang);$_GET['url']='deliveries';
    foreach(['index','receive'] as $view){
        ob_start();$container->get(Controller::class)->view('deliveries/'.$view,$base+$service->screen($view==='receive'?40:null));$html=ob_get_clean();
        $dom=new DOMDocument();@$dom->loadHTML($html);$xpath=new DOMXPath($dom);
        $expect($xpath->query('//a[@href="'.ROOT.'/deliveries"]')->length>=2,'Delivery navigation in '.$lang);
        $expect(!str_contains($html,'<script>alert(1)</script>'),'Escaped supplier and product names');
        $title=$xpath->query('//h1[contains(@class,"k-title")]');
        $expect($title->length===1&&trim($title->item(0)->textContent)!=='','Localized title, once, in the shared style');
        $expect(!preg_match('/\{(n|id|packs|date|total)\}/',strip_tags(preg_replace('/<script\b.*?<\/script>|data-pallet-text="[^"]*"/s','',$html))),'No unfilled placeholder in '.$lang);
        $expect(!str_contains($html,'quantity_hint')&&!str_contains($html,'recent_hint'),'Removed introductory descriptions');
        if($view==='index'){
            $expect(!str_contains($html,'3,00'),'Package total has no decimal zeros');
            $expect($xpath->query('//*[@id="kux-section-incoming"]//a[@href="'.ROOT.'/deliveries/40"]')->length===1,'In-transit order appears in incoming deliveries');
            $expect($xpath->query('//a[@href="'.ROOT.'/deliveries/41"]')->length===0,'Archived order from an older API is hidden');
            $row=$xpath->query('//*[@id="kux-section-incoming"]//a')->item(0);$kit=new App\Kitchen\core\Twig\KitExtension($lang);
            $expect(str_contains($row->textContent,$kit->dateShort('2026-11-05')),'Short date in the row, not 05.11.2026');
            $expect($xpath->query('.//*[contains(@class,"k-state") and contains(@class,"is-run")]',$row)->length===1,'In transit is a blue word');
            $done=$xpath->query('//*[@id="kux-section-received"]//a')->item(0);
            $expect($xpath->query('.//*[contains(@class,"k-state")]',$done)->length===0,'The received tab does not repeat the state on each row');
            $expect(str_contains($done->textContent,$kit->number(1250,0)),'Packs are written with the shared thousands separator');
            if($lang==='fr')$expect(str_contains($row->textContent,'1 produit, 3 colis')&&str_contains($done->textContent,'5 produits'),'Singular and plural');
        }
        if($view==='receive') {
            $expect($xpath->query('//*[contains(@class,"dl-ordered")]')->length===2,'Ordered quantities have their own column');
            $expect($xpath->query('//input[starts-with(@id,"qty-") and @step="1"]')->length===2,'Whole packages only');
            $expect($xpath->query('//input[@id="qty-1" and @value="2"]')->length===1,'Receipt defaults to quantity declared on the WDT line');
            $expect($xpath->query('//form[@id="dlPalletScan"]//input[@id="dlPalletCode"]')->length===1
                && $xpath->query('//form[@id="dlForm"]//input[@id="dlPalletCode"]')->length===0,'Pallet code never submits the receipt');
            $expect(!str_contains($html,'1 opakowanie ='),'Pack contents removed');
            $expect($xpath->query('//*[contains(@class,"dl-cols")]')->length===1,'Columns are named in the list, not on each product');
            $expect($xpath->query('//header//input[@form="dlForm"]')->length===2,'Date and time stand in the page head and still belong to the receipt');
            $expect($xpath->query('//*[contains(concat(" ",@class," ")," k-btn-p ")]')->length===2,'One main button on the screen, one in the window');
            $expect($xpath->query('//dialog[@id="dlConfirm"]//button')->length===2,'The window offers two answers');
        }
        if($view==='receive')$expect($xpath->query('//input[@id="dlDate" and @type="date"] | //input[@id="dlTime" and @type="time"]')->length===2,'Separate editable date and time controls');
        if($lang==='pl')file_put_contents($dir.'/'.$view.'.html',$html);
    }
}
GlobalRegistry::set('lang_code','pl');
$materialApi->fail=false;
ob_start();$container->get(Controller::class)->view('deliveries/receive',$base+(new DeliveryService($repository,$materials))->screen(40));$html=ob_get_clean();
$dom=new DOMDocument();@$dom->loadHTML($html);$xpath=new DOMXPath($dom);
$expect($xpath->query('//*[contains(@class,"dl-group-title")]')->length===2,'Category headings in the receipt');
$expect($xpath->query('//section[contains(@class,"dl-line")][1]/@data-index')->item(0)?->nodeValue==='0'&&$xpath->query('//input[@id="qty-2"]')->length===1,'Grouped lines keep their API index and field ids');
$materialApi->fail=true;
$legacy = $order;
$legacy['shipment_revision'] = 0;
foreach (array_keys($legacy['lines']) as $index) unset($legacy['lines'][$index]['pallet_id']);
$mixed = $order;
$mixed['lines'][1]['pallet_id'] = null;
// Ce que l'API ne dit pas n'est pas inventé : ni 0 produit, ni code technique, ni nom vide.
$repository->bare=true;$_GET['url']='deliveries';
foreach(['fr','nl','en','it','pl'] as $lang){
    GlobalRegistry::set('lang_code',$lang);ob_start();$container->get(Controller::class)->view('deliveries/index',$base+$service->screen(null));$html=ob_get_clean();
    $dom=new DOMDocument();@$dom->loadHTML($html);$xpath=new DOMXPath($dom);$row=$xpath->query('//a[contains(@class,"dl-order") and contains(@href,"/43")]')->item(0);
    $expect($row!==null&&trim($xpath->query('.//*[contains(@class,"dl-order-q")]',$row)->item(0)->textContent)===''&&str_contains($xpath->query('.//b',$row)->item(0)->textContent,"\u{2014}"),'Missing counts and name are not made up in '.$lang);
    $expect(!str_contains($html,'PARTLY_LOST'),'No raw status code in '.$lang);
}
$repository->bare=false;
foreach(['legacy'=>['available'=>true,'order'=>$legacy,'has_shift'=>false], 'mixed'=>['available'=>true,'order'=>$mixed,'has_shift'=>false], 'empty'=>['available'=>true,'orders'=>[],'has_shift'=>true], 'unavailable'=>['available'=>false,'orders'=>[],'has_shift'=>true], 'closed'=>['available'=>true,'order'=>array_replace($order,['can_receive'=>false,'status'=>'DELIVERED','delivered_on'=>'2026-11-03 09:45:00']),'has_shift'=>true], 'archived'=>['available'=>true,'order'=>array_replace($order,['can_receive'=>false,'status'=>'ARCHIVED','delivered_on'=>null]),'has_shift'=>true], 'anonymous'=>['available'=>true,'order'=>$order,'has_shift'=>false]] as $name=>$data){
    ob_start();$container->get(Controller::class)->view('deliveries/'.(isset($data['order'])?'receive':'index'),$base+$data);$html=ob_get_clean();
    file_put_contents($dir.'/'.$name.'.html',$html);
    if(isset($data['order']))$expect(!str_contains($html,'id="dlSave"'),'Read-only delivery has no save button');
    if(in_array($name,['closed','archived'],true)){
        $dom=new DOMDocument();@$dom->loadHTML($html);$xpath=new DOMXPath($dom);
        $expect($xpath->query('//*[@id="dlForm"]//input | //*[@id="dlForm"]//button')->length===0,'Closed delivery uses text, never disabled controls');
        $expect(!str_contains($html,'Ta dostawa została już przyjęta.')&&!str_contains($html,'To zamówienie nie jest dostępne do przyjęcia.'),'No redundant closed-delivery notice');
        $expect($xpath->query('//*[@id="dlConfirm"]')->length===0,'Closed delivery has no save confirmation dialog');
        if($name==='closed')$expect(str_contains($html,(new App\Kitchen\core\Twig\KitExtension('pl'))->dateShort('2026-11-03 09:45:00',true)),'Stored receipt date displayed instead of current time');
        $expect($xpath->query('//*[contains(@class,"dl-entry") or contains(@class,"k-step")]')->length===0&&$xpath->query('//*[contains(@class,"dl-diff-cell")]')->length===2,'A received delivery keeps its three tiles');
        $expect(str_contains($xpath->query('//*[contains(@class,"dl-difference")]')->item(0)->textContent,"\u{2212}1"),'Real minus sign');
    }
}
$preparing=array_replace($order, ['status'=>'NEW','erp_progress'=>'PREPARING']);
$ready=array_replace($order, ['status'=>'NEW','erp_progress'=>'READY','product_count'=>1,'pack_count'=>12]);
foreach (['index'=>['orders'=>[$ready]],'receive'=>['order'=>$preparing]] as $view=>$screen) {
    ob_start();
    $container->get(Controller::class)->view('deliveries/'.$view,$base+['available'=>true,'has_shift'=>false]+$screen);
    $html=ob_get_clean();
    $expect(str_contains($html,$view==='index'?'Gotowe do wysyłki':'W przygotowaniu'),'Progress label');
}
$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
foreach([['GET','/deliveries'],['GET','/deliveries/40'],['POST','/ajax/deliveries/40/receive']] as [$method,$path])$expect($dispatcher->dispatch($method,$path)[0]===FastRoute\Dispatcher::FOUND,'Registered route '.$path);
// No screen speaks of mapping, of base units or of a result it does not understand.
foreach(['fr'=>'/correspondance|r\x{e9}sultat est incertain|administrateur|Panel|exclu/iu','nl'=>'/koppeling|beheerder|Panel|resultaat is onzeker/iu','en'=>'/mapping|administrator|Panel/iu','it'=>'/corrispondenz|amministratore|Panel/iu','pl'=>'/powiązani|administrator|Panel/iu'] as $lang=>$words)
    $expect(!preg_match($words,implode("\n",json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/deliveries.json'),true))),'Plain words in '.$lang);
echo "Kitchen deliveries: $checks checks PASS\n";
